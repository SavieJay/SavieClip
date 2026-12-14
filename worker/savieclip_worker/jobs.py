"""Job handlers. Each takes a claimed job row and a DB connection."""

from __future__ import annotations

import logging
import tempfile
import time
from pathlib import Path
from typing import Any, Callable

import psycopg

from . import db, importer, storage
from .chapters import Chapter, chapter_index
from .config import settings
from .errors import UserFacingError
from .media import extract_audio, probe
from .picking import Pick, pick_clips
from .publishing.jobs import check_accounts, publish_gave_up, publish_post
from .framing import Analysis, Plan, analyse, plan_for, thumbnail
from .render import Brand, RenderSpec, clip_range, clip_words, render_clip
from .scripture import DEFAULT_TRANSLATION, TRANSLATIONS, cards_for
from .sentences import build_sentences
from .transcribe import get_transcriber

log = logging.getLogger(__name__)


class Context:
    """What a handler needs: the DB connection and a way to report progress (which is also the heartbeat)."""

    def __init__(self, conn: psycopg.Connection, job: dict[str, Any]):
        self.conn = conn
        self.job = job
        self._last = 0.0

    def progress(self, fraction: float | None = None) -> None:
        now = time.monotonic()
        if now - self._last > 5:
            db.heartbeat(self.conn, self.job["id"], fraction)
            self._last = now


def _project(conn: psycopg.Connection, project_id: str) -> dict[str, Any]:
    row = conn.execute("select * from projects where id = %s", (project_id,)).fetchone()
    if row is None:
        raise UserFacingError("This project no longer exists.")
    return row


def _set_project(conn: psycopg.Connection, project_id: str, **fields: Any) -> None:
    cols = ", ".join(f"{k} = %s" for k in fields)
    conn.execute(f"update projects set {cols}, updated_at = now() where id = %s", (*fields.values(), project_id))


def _vocabulary(conn: psycopg.Connection, user_id: str) -> list[str]:
    row = conn.execute("select vocabulary from profiles where user_id = %s", (user_id,)).fetchone()
    text = (row or {}).get("vocabulary") or ""
    return [line.strip() for line in text.splitlines() if line.strip()][:200]


def _save_chapters(conn: psycopg.Connection, project_id: str, chapters: list[Chapter], sentences: list[dict]) -> None:
    conn.execute("delete from chapters where project_id = %s", (project_id,))
    for k, c in enumerate(chapters):
        j = c.to_json(sentences)
        conn.execute(
            """insert into chapters (project_id, idx, start_sentence, end_sentence, start_sec, end_sec, title, kind, summary)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (project_id, k, j["start_sentence"], j["end_sentence"], j["start_sec"], j["end_sec"], j["title"], j["kind"], j["summary"]),
        )


def _chapters(conn: psycopg.Connection, project_id: str) -> list[Chapter]:
    rows = conn.execute(
        "select start_sentence, end_sentence, title, kind, summary from chapters where project_id = %s order by idx",
        (project_id,),
    ).fetchall()
    return [Chapter(r["start_sentence"], r["end_sentence"], r["title"], r["kind"], r["summary"]) for r in rows]


def _insert_clips(
    conn: psycopg.Connection,
    project_id: str,
    picks: list[Pick],
    sentences: list[dict],
    focus: str | None,
    chapters: list[Chapter] | None = None,
) -> list[str]:
    start_rank = conn.execute(
        "select coalesce(max(rank), 0) as r from clips where project_id = %s", (project_id,)
    ).fetchone()["r"]
    ids = []
    for n, p in enumerate(picks, start=1):
        row = conn.execute(
            """insert into clips (project_id, rank, start_sentence, end_sentence, start_sec, end_sec,
                   title, hook, payoff, reason, context_warning, focus, picker, chapter_idx)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) returning id""",
            (
                project_id, start_rank + n, p.start, p.end, sentences[p.start]["s"], sentences[p.end]["e"],
                p.title, p.hook, p.payoff, p.reason, p.context_warning or None, focus, p.picker,
                chapter_index(chapters or [], p.start, p.end),
            ),
        ).fetchone()
        ids.append(str(row["id"]))
    return ids


# ---------------------------------------------------------------------------


def _import(conn: psycopg.Connection, ctx: Context, project: dict, workdir: Path) -> Path:
    """Copies a linked video into storage. source_size is set once it's stored, so a retry doesn't fetch it again."""
    pid = str(project["id"])
    name = importer.source_name(project["source_url"])
    _set_project(conn, pid, status="importing", status_detail=f"Copying your video from {name}", error=None)
    last = [0.0]

    def progress(done: int, total: int | None) -> None:
        now = time.monotonic()
        if now - last[0] < 2:
            return
        last[0] = now
        size = f"{done / 1024**2:.0f} MB"
        detail = f"Copying from {name}: {done * 100 // total}% of {total / 1024**2:.0f} MB" if total else f"Copying from {name}: {size}"
        _set_project(conn, pid, status_detail=detail)
        if total:
            ctx.progress(0.05 * done / total)

    path = importer.fetch(project["source_url"], workdir / ("source" + Path(project["source_key"]).suffix), progress)
    storage.put(path, project["source_key"])
    _set_project(conn, pid, source_size=path.stat().st_size)
    return path


def process_project(ctx: Context, payload: dict[str, Any]) -> None:
    """Probe → transcribe → build sentences → pick clips → queue previews."""
    conn = ctx.conn
    project = _project(conn, payload["projectId"])
    pid = str(project["id"])

    with tempfile.TemporaryDirectory(prefix="savieclip-") as tmp:
        workdir = Path(tmp)
        if project.get("source_url") and not project["source_size"]:
            source = _import(conn, ctx, project, workdir)
        else:
            source = None
        _set_project(conn, pid, status="transcribing", status_detail="Reading your video", error=None)
        if source is None:
            source = storage.fetch(project["source_key"], workdir)
        info = probe(source)
        if info.duration > settings.max_source_seconds:
            hours = settings.max_source_seconds / 3600
            raise UserFacingError(f"This video is longer than {hours:.0f} hours. Please trim it and upload again.")
        if info.duration < 20:
            raise UserFacingError("This video is under 20 seconds, which is too short to make clips from.")
        _set_project(conn, pid, duration_sec=info.duration, width=info.width, height=info.height)

        _set_project(conn, pid, status_detail="Preparing the audio")
        audio = extract_audio(source, workdir / "audio.mp3")
        ctx.progress(0.1)

        def report(detail: str, fraction: float) -> None:
            _set_project(conn, pid, status_detail=detail)
            ctx.progress(0.1 + 0.6 * fraction)

        transcriber = get_transcriber()
        words = transcriber.transcribe(audio, info.duration, project["language"], _vocabulary(conn, project["user_id"]), report)
        if not words:
            raise UserFacingError("We couldn't hear any speech in this video.")
        sentences = build_sentences(words)
        conn.execute(
            """insert into transcripts (project_id, provider, language, words, sentences)
               values (%s, %s, %s, %s, %s)
               on conflict (project_id) do update set provider = excluded.provider, language = excluded.language,
                 words = excluded.words, sentences = excluded.sentences""",
            (pid, transcriber.name, project["language"], db.to_json(words), db.to_json(sentences)),
        )

    _set_project(conn, pid, status="picking", status_detail="Finding the best moments")
    ctx.progress(0.75)
    picks, chapters = pick_clips(
        sentences, duration=info.duration, content_type=project["content_type"], language=project["language"]
    )
    conn.execute("delete from clips where project_id = %s", (pid,))  # a retried job starts clean
    _save_chapters(conn, pid, chapters, sentences)
    clip_ids = _insert_clips(conn, pid, picks, sentences, None, chapters)
    for cid in clip_ids:
        db.enqueue(conn, "render_preview", {"clipId": cid})
    _set_project(conn, pid, status="ready", status_detail=f"Found {len(clip_ids)} clips")


def pick_clips_job(ctx: Context, payload: dict[str, Any]) -> None:
    """'Find me a clip about…' (or 'find clips in this chapter'): adds clips without repeating existing ones."""
    conn = ctx.conn
    project = _project(conn, payload["projectId"])
    pid = str(project["id"])
    focus = str(payload.get("focus") or "").strip()[:200] or None
    transcript = conn.execute("select sentences from transcripts where project_id = %s", (pid,)).fetchone()
    if transcript is None:
        raise UserFacingError("This video hasn't been transcribed yet.")
    sentences = transcript["sentences"]
    existing = conn.execute(
        "select start_sentence, end_sentence from clips where project_id = %s and not deleted", (pid,)
    ).fetchall()
    stored = _chapters(conn, pid)
    within = payload.get("chapter")
    within = int(within) if isinstance(within, int) and 0 <= within < len(stored) else None
    where = f' in "{stored[within].title}"' if within is not None else ""
    _set_project(conn, pid, status_detail=f'Searching for "{focus}"' if focus else f"Finding more moments{where}")
    picks, chapters = pick_clips(
        sentences,
        duration=project["duration_sec"] or 0,
        content_type=project["content_type"],
        language=project["language"],
        focus=focus,
        avoid=[(r["start_sentence"], r["end_sentence"]) for r in existing],
        chapters=stored or None,  # a project from before chapters existed gets them now
        within=within,
    )
    if not stored:
        _save_chapters(conn, pid, chapters, sentences)
        conn.execute(
            """update clips c set chapter_idx = ch.idx from chapters ch
               where c.project_id = %s and ch.project_id = c.project_id
                 and (c.start_sentence + c.end_sentence) / 2 between ch.start_sentence and ch.end_sentence""",
            (pid,),
        )
    clip_ids = _insert_clips(conn, pid, picks, sentences, focus, chapters)
    for cid in clip_ids:
        db.enqueue(conn, "render_preview", {"clipId": cid})
    detail = f'Found {len(clip_ids)} new clips for "{focus}"' if focus else f"Found {len(clip_ids)} more clips{where}"
    if not clip_ids:
        detail = f'No new clips found for "{focus}"' if focus else f"No more clips found{where}"
    _set_project(conn, pid, status_detail=detail)


def _clip(conn: psycopg.Connection, clip_id: str) -> dict[str, Any]:
    clip = conn.execute("select * from clips where id = %s", (clip_id,)).fetchone()
    if clip is None:
        raise UserFacingError("This clip no longer exists.")
    return clip


def _clip_prefix(project: dict[str, Any], clip: dict[str, Any]) -> str:
    return f"users/{project['user_id']}/projects/{project['id']}/clips/{clip['id']}"


def _analysis(
    ctx: Context, clip: dict[str, Any], project: dict[str, Any], source: Path, workdir: Path
) -> Analysis | None:
    """Faces in the clip, from the stored analysis when it covers exactly this clip, else worked out now."""
    if project["width"] is None or project["height"] is None:
        return None
    start, end = clip_range(clip["start_sec"], clip["end_sec"], project["duration_sec"])
    stored = clip.get("framing")
    if stored and stored.get("version") == 1 and stored["range"] == [round(start, 3), round(end, 3)]:
        return Analysis.from_json(stored)
    try:
        analysis = analyse(source, start, end, project["width"], project["height"])
    except Exception:  # framing is a nicety: never fail a render because face detection did
        log.exception("face analysis failed for clip %s", clip["id"])
        return None
    ctx.progress()
    prefix = _clip_prefix(project, clip)
    for person in analysis.people:
        try:
            thumb = thumbnail(source, analysis, person, workdir / f"person-{person.id}.jpg")
            key = f"{prefix}/people-{round(start * 1000)}-{person.id}.jpg"
            storage.put(thumb, key, "image/jpeg")
            person.thumb_key = key
        except Exception:
            log.exception("thumbnail failed for clip %s person %s", clip["id"], person.id)
    # Only store it if the clip still has the bounds it was worked out for.
    conn = ctx.conn
    conn.execute(
        "update clips set framing = %s where id = %s and start_sec = %s and end_sec = %s",
        (db.to_json(analysis.to_json()), clip["id"], clip["start_sec"], clip["end_sec"]),
    )
    return analysis


def _brand(conn: psycopg.Connection, user_id: str, workdir: Path) -> tuple[Brand, str | None]:
    """The user's brand kit (and their preferred caption style), with the logo fetched locally."""
    row = conn.execute("select * from brand_kits where user_id = %s", (user_id,)).fetchone()
    if row is None:
        return Brand(), None
    logo = None
    if row["logo_key"]:
        try:
            logo = storage.fetch(row["logo_key"], workdir)
        except Exception:
            log.exception("could not fetch logo %s", row["logo_key"])
    brand = Brand(
        font=row["font"],
        text_color=row["text_color"],
        highlight_color=row["highlight_color"],
        caption_position=row["caption_position"],
        logo_path=logo,
        logo_position=row["logo_position"],
        logo_size=row["logo_size"],
        end_card=row["end_card_text"],
    )
    return brand, row["caption_style"]


def _scripture(conn: psycopg.Connection, clip: dict[str, Any], user_id: str, words: list[dict]) -> list[dict]:
    """Finds the scripture references said in the clip, stores them for the editor, and returns
    the cards to burn in: none when the user turned cards off for this clip or by default."""
    profile = conn.execute(
        "select scripture_cards, scripture_translation from profiles where user_id = %s", (user_id,)
    ).fetchone() or {"scripture_cards": True, "scripture_translation": DEFAULT_TRANSLATION}
    chosen = clip.get("scripture_settings") or {}
    translation = chosen.get("translation") or profile["scripture_translation"]
    if translation not in TRANSLATIONS:
        translation = DEFAULT_TRANSLATION
    cards = cards_for(
        words,
        translation=translation,
        hidden=set(chosen.get("hidden") or []),
        custom={k: str(v) for k, v in (chosen.get("text") or {}).items()},
    )
    # Stored only if the clip still has the bounds these were found for.
    conn.execute(
        "update clips set scripture = %s where id = %s and start_sec = %s and end_sec = %s",
        (db.to_json(cards), clip["id"], clip["start_sec"], clip["end_sec"]),
    )
    on = chosen.get("on")
    if on is None:
        on = profile["scripture_cards"]
    return [c for c in cards if c["show"]] if on else []


def _render(
    ctx: Context,
    clip: dict[str, Any],
    *,
    key: str,
    aspect: str,
    short_side: int,
    crf: int,
    caption_style: str | None,
    watermark: bool,
) -> Plan:
    conn = ctx.conn
    project = _project(conn, str(clip["project_id"]))
    words = conn.execute("select words from transcripts where project_id = %s", (project["id"],)).fetchone()["words"]
    with tempfile.TemporaryDirectory(prefix="savieclip-") as tmp:
        workdir = Path(tmp)
        source = storage.fetch(project["source_key"], workdir)
        analysis = _analysis(ctx, clip, project, source, workdir)
        plan = plan_for(analysis, aspect, clip["framing_mode"], clip["framing_person_cx"])
        brand, brand_style = _brand(conn, project["user_id"], workdir)
        start, end = clip_range(clip["start_sec"], clip["end_sec"], project["duration_sec"])
        cards = _scripture(conn, clip, project["user_id"], clip_words(words, start, end))
        spec = RenderSpec(
            start=clip["start_sec"],
            end=clip["end_sec"],
            aspect=aspect,
            short_side=short_side,
            crf=crf,
            caption_style=caption_style or brand_style or "bold",
            watermark=watermark,
            plan=plan,
            brand=brand,
            scripture=cards,
        )
        out = render_clip(
            source,
            workdir / "out.mp4",
            words=words,
            spec=spec,
            src_w=project["width"],
            src_h=project["height"],
            duration=project["duration_sec"],
            workdir=workdir,
            analysis=analysis,
        )
        storage.put(out, key)
    return plan


def render_preview(ctx: Context, payload: dict[str, Any]) -> None:
    """A light 360p preview: cheap to make and cheap on mobile data to watch."""
    conn = ctx.conn
    clip = _clip(conn, payload["clipId"])
    rev = clip["preview_rev"]
    conn.execute(
        "update clips set preview_status = 'rendering', updated_at = now() where id = %s and preview_rev = %s",
        (clip["id"], rev),
    )
    project = _project(conn, str(clip["project_id"]))
    # The key includes the revision so a changed clip never shows a stale cached preview.
    key = f"{_clip_prefix(project, clip)}/preview-r{rev}.mp4"
    _render(ctx, clip, key=key, aspect="9:16", short_side=360, crf=28, caption_style=None, watermark=False)
    # Only publish if nothing changed the clip while it rendered; a newer job is on its way otherwise.
    conn.execute(
        """update clips set preview_status = 'ready', preview_key = %s, updated_at = now()
           where id = %s and preview_rev = %s""",
        (key, clip["id"], rev),
    )


def render_export(ctx: Context, payload: dict[str, Any]) -> None:
    conn = ctx.conn
    export = conn.execute("select * from exports where id = %s", (payload["exportId"],)).fetchone()
    if export is None:
        raise UserFacingError("This export no longer exists.")
    conn.execute("update exports set status = 'rendering', updated_at = now() where id = %s", (export["id"],))
    clip = _clip(conn, str(export["clip_id"]))
    project = _project(conn, str(clip["project_id"]))
    key = f"users/{project['user_id']}/projects/{project['id']}/exports/{export['id']}.mp4"
    plan = _render(
        ctx, clip, key=key, aspect=export["aspect"], short_side=1080, crf=20,
        caption_style=export["caption_style"], watermark=export["watermark"],
    )
    conn.execute(
        "update exports set status = 'done', output_key = %s, framing = %s, error = null, updated_at = now() where id = %s",
        (key, plan.mode, export["id"]),
    )


# ---------------------------------------------------------------------------
# What happens when a job has failed for good.


def on_final_failure(conn: psycopg.Connection, job: dict[str, Any], message: str) -> None:
    payload = job["payload"]
    if job["type"] == "process_project":
        _set_project(conn, payload["projectId"], status="failed", status_detail=None, error=message)
    elif job["type"] == "pick_clips":
        _set_project(conn, payload["projectId"], status_detail="Search failed. Please try again.")
    elif job["type"] == "render_preview":
        conn.execute("update clips set preview_status = 'failed', updated_at = now() where id = %s", (payload["clipId"],))
    elif job["type"] == "render_export":
        refund_export(conn, payload["exportId"], message)
    elif job["type"] == "publish_post":
        publish_gave_up(conn, payload, message)


def refund_export(conn: psycopg.Connection, export_id: str, message: str) -> None:
    """Marks an export failed and gives its allowance back. Safe to call twice: the ledger's
    unique (reason, ref_id) index means a refund can only ever be applied once."""
    with db.transaction(conn):
        export = conn.execute(
            "update exports set status = 'failed', error = %s, updated_at = now() where id = %s returning user_id, credits_charged",
            (message, export_id),
        ).fetchone()
        if export and export["credits_charged"] > 0:
            conn.execute(
                """insert into credit_ledger (user_id, delta, reason, ref_id) values (%s, %s, 'refund', %s)
                   on conflict (reason, ref_id) do nothing""",
                (export["user_id"], export["credits_charged"], export_id),
            )


HANDLERS: dict[str, Callable[[Context, dict[str, Any]], None]] = {
    "process_project": process_project,
    "pick_clips": pick_clips_job,
    "render_preview": render_preview,
    "render_export": render_export,
    "publish_post": publish_post,
    "check_accounts": check_accounts,
}
