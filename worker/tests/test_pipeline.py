"""Runs the real pipeline (Postgres + ffmpeg) on a generated video.

Needs a Postgres database; set TEST_DATABASE_URL (default: the local savieclip_test database).
The schema comes from the web app's Drizzle migrations, so the two can't drift apart.
"""

import os
import subprocess
import uuid
from pathlib import Path

import psycopg
import pytest

REPO = Path(__file__).resolve().parents[2]
TEST_DB = os.environ["DATABASE_URL"]  # set by conftest.py


@pytest.fixture(scope="module")
def env():
    try:
        admin = psycopg.connect(TEST_DB, autocommit=True)
    except psycopg.OperationalError:
        pytest.skip("test database not available")
    admin.execute("drop schema public cascade; create schema public;")
    for sql in sorted((REPO / "web" / "drizzle").glob("*.sql")):
        admin.execute(sql.read_text())
    admin.close()

    from savieclip_worker.config import settings

    return settings.storage_local_dir


def make_video(path: Path, seconds: int = 150) -> None:
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=size=1280x720:rate=25:duration={seconds}",
         "-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}", "-c:v", "libx264", "-preset", "ultrafast",
         "-c:a", "aac", "-shortest", str(path)],
        check=True,
    )


def test_full_pipeline_and_refund(env):
    from savieclip_worker import db, main
    from savieclip_worker.jobs import refund_export

    conn = db.connect()
    user_id = "u_" + uuid.uuid4().hex[:8]
    conn.execute("insert into users (id, name, email) values (%s, 'Test', %s)", (user_id, f"{user_id}@example.com"))
    conn.execute("insert into profiles (user_id) values (%s)", (user_id,))
    conn.execute("insert into credit_ledger (user_id, delta, reason, ref_id) values (%s, 900, 'signup_bonus', %s)", (user_id, user_id))

    key = f"users/{user_id}/projects/p1/source.mp4"
    src = env / key
    src.parent.mkdir(parents=True)
    make_video(src)
    pid = conn.execute(
        """insert into projects (user_id, title, status, source_key, source_filename, source_size, content_type)
           values (%s, 'Sunday service', 'queued', %s, 'service.mp4', %s, 'sermon') returning id""",
        (user_id, key, src.stat().st_size),
    ).fetchone()["id"]
    db.enqueue(conn, "process_project", {"projectId": str(pid)})

    while main.run_one(conn):
        pass

    project = conn.execute("select * from projects where id = %s", (pid,)).fetchone()
    assert project["status"] == "ready", project["error"]
    assert 149 < project["duration_sec"] < 151 and project["width"] == 1280
    clips = conn.execute("select * from clips where project_id = %s order by rank", (pid,)).fetchall()
    assert len(clips) >= 2
    for c in clips:
        assert c["preview_status"] == "ready"
        assert (env / c["preview_key"]).stat().st_size > 10_000
        assert 15 <= c["end_sec"] - c["start_sec"] <= 90
        assert c["reason"]

    # Chapters cover the whole video, and every clip knows which chapter it comes from.
    chapters = conn.execute("select * from chapters where project_id = %s order by idx", (pid,)).fetchall()
    assert chapters and chapters[0]["start_sentence"] == 0
    for a, b in zip(chapters, chapters[1:]):
        assert b["start_sentence"] == a["end_sentence"] + 1
    assert all(c["chapter_idx"] is not None for c in clips)

    # A clip where a verse is quoted gets a scripture card, in the profile's translation.
    sentences = conn.execute("select sentences from transcripts where project_id = %s", (pid,)).fetchone()["sentences"]
    verse = next(s["i"] for s in sentences if "Galatians" in s["text"])
    s0, s1 = max(0, verse - 1), min(len(sentences) - 1, verse + 2)
    conn.execute("update profiles set scripture_translation = 'BSB' where user_id = %s", (user_id,))
    cid = conn.execute(
        """insert into clips (project_id, rank, start_sentence, end_sentence, start_sec, end_sec, title, hook, payoff, reason, picker)
           values (%s, 99, %s, %s, %s, %s, 'Harvest', 'h', 'p', 'r', 'test') returning id""",
        (pid, s0, s1, sentences[s0]["s"], sentences[s1]["e"]),
    ).fetchone()["id"]
    db.enqueue(conn, "render_preview", {"clipId": str(cid)})
    while main.run_one(conn):
        pass
    card_clip = conn.execute("select * from clips where id = %s", (cid,)).fetchone()
    assert card_clip["preview_status"] == "ready"
    [card] = card_clip["scripture"]
    assert card["ref"] == "Galatians 6:9" and card["show"]
    assert card["text"] == card["texts"]["BSB"] and "weary" in card["text"]
    assert 0 < card["at"] < card_clip["end_sec"] - card_clip["start_sec"]

    # Topic search adds new, non-overlapping clips.
    db.enqueue(conn, "pick_clips", {"projectId": str(pid), "focus": "seed and soil"})
    while main.run_one(conn):
        pass
    after = conn.execute("select count(*) as n from clips where project_id = %s", (pid,)).fetchone()["n"]
    assert after >= len(clips)

    # Export a clip at full size with the watermark.
    clip = clips[0]
    cost = int(clip["end_sec"] - clip["start_sec"]) + 1
    eid = conn.execute(
        """insert into exports (clip_id, user_id, aspect, caption_style, watermark, credits_charged)
           values (%s, %s, '9:16', 'boxed', true, %s) returning id""",
        (clip["id"], user_id, cost),
    ).fetchone()["id"]
    conn.execute("insert into credit_ledger (user_id, delta, reason, ref_id) values (%s, %s, 'export', %s)", (user_id, -cost, str(eid)))
    db.enqueue(conn, "render_export", {"exportId": str(eid)})
    while main.run_one(conn):
        pass
    export = conn.execute("select * from exports where id = %s", (eid,)).fetchone()
    assert export["status"] == "done"
    out = env / export["output_key"]
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(out)],
        capture_output=True, text=True, check=True,
    )
    assert probe.stdout.strip() == "1080,1920"

    # A failed export is refunded exactly once, however many times failure is reported.
    refund_export(conn, str(eid), "test failure")
    refund_export(conn, str(eid), "test failure")
    balance = conn.execute("select sum(delta)::int as b from credit_ledger where user_id = %s", (user_id,)).fetchone()["b"]
    assert balance == 900


def test_bad_upload_fails_without_retry(env):
    from savieclip_worker import db, main

    conn = db.connect()
    user_id = "u_" + uuid.uuid4().hex[:8]
    conn.execute("insert into users (id, name, email) values (%s, 'Test', %s)", (user_id, f"{user_id}@example.com"))
    key = f"users/{user_id}/projects/p2/source.mp4"
    (env / key).parent.mkdir(parents=True)
    (env / key).write_bytes(b"this is not a video")
    pid = conn.execute(
        """insert into projects (user_id, title, status, source_key, source_filename, source_size)
           values (%s, 'Broken', 'queued', %s, 'x.mp4', 19) returning id""",
        (user_id, key),
    ).fetchone()["id"]
    db.enqueue(conn, "process_project", {"projectId": str(pid)})
    while main.run_one(conn):
        pass
    project = conn.execute("select status, error from projects where id = %s", (pid,)).fetchone()
    assert project["status"] == "failed"
    assert "couldn't read this file" in project["error"]
    job = conn.execute("select attempts, status from jobs where payload->>'projectId' = %s", (str(pid),)).fetchone()
    assert job == {"attempts": 1, "status": "failed"}


def test_framing_brand_kit_and_stale_previews(env, monkeypatch):
    from savieclip_worker import db, jobs, main
    from test_framing import make_video as face_video

    conn = db.connect()
    user_id = "u_" + uuid.uuid4().hex[:8]
    conn.execute("insert into users (id, name, email) values (%s, 'Test', %s)", (user_id, f"{user_id}@example.com"))
    conn.execute("insert into profiles (user_id) values (%s)", (user_id,))
    key = f"users/{user_id}/projects/p3/source.mp4"
    src = env / key
    src.parent.mkdir(parents=True)
    # A speaker walking back and forth for a minute.
    face_video(src.parent, "source.mp4", ["x='40+(W-w-80)*(0.5+0.5*sin(t/4))':y=140"], seconds=60)
    pid = conn.execute(
        """insert into projects (user_id, title, status, source_key, source_filename, source_size, content_type)
           values (%s, 'Walk', 'queued', %s, 'walk.mp4', %s, 'sermon') returning id""",
        (user_id, key, src.stat().st_size),
    ).fetchone()["id"]
    db.enqueue(conn, "process_project", {"projectId": str(pid)})
    while main.run_one(conn):
        pass

    clip = conn.execute("select * from clips where project_id = %s order by rank limit 1", (pid,)).fetchone()
    assert clip["preview_status"] == "ready"
    framing = clip["framing"]
    assert framing and len(framing["people"]) == 1
    assert (env / framing["people"][0]["thumbKey"]).stat().st_size > 1000

    # A brand kit with a logo and an end card; then the user picks "whole frame".
    logo_key = f"users/{user_id}/brand/logo.png"
    (env / logo_key).parent.mkdir(parents=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=200x80", "-frames:v", "1",
                    str(env / logo_key)], check=True)
    conn.execute(
        """insert into brand_kits (user_id, font, caption_style, logo_key, logo_position, end_card_text)
           values (%s, 'anton', 'clean', %s, 'top-right', 'See you Sunday')""",
        (user_id, logo_key),
    )

    # Something changes the clip while its preview renders: that render must not be published.
    real_render = jobs.render_clip

    def render_and_change(*args, **kwargs):
        out = real_render(*args, **kwargs)
        conn.execute("update clips set preview_rev = preview_rev + 1 where id = %s", (clip["id"],))
        return out

    conn.execute("update clips set framing_mode = 'fit', preview_rev = preview_rev + 1 where id = %s", (clip["id"],))
    db.enqueue(conn, "render_preview", {"clipId": str(clip["id"])})
    monkeypatch.setattr(jobs, "render_clip", render_and_change)
    assert main.run_one(conn)
    monkeypatch.setattr(jobs, "render_clip", real_render)
    stale = conn.execute("select preview_key, preview_rev from clips where id = %s", (clip["id"],)).fetchone()
    assert stale["preview_key"] == clip["preview_key"], "a stale render must not replace the preview"

    db.enqueue(conn, "render_preview", {"clipId": str(clip["id"])})
    while main.run_one(conn):
        pass
    fresh = conn.execute("select preview_key, preview_status from clips where id = %s", (clip["id"],)).fetchone()
    assert fresh["preview_status"] == "ready"
    assert fresh["preview_key"].endswith(f"preview-r{stale['preview_rev']}.mp4")

    # The logo sits top-right in the new preview.
    frame = env / "frame.png"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1", "-i", str(env / fresh["preview_key"]), "-frames:v", "1",
                    str(frame)], check=True)
    import cv2

    img = cv2.imread(str(frame))
    b, g, r = (int(v) for v in img[22, img.shape[1] - 22])
    assert r > 180 and g < 80 and b < 80

    # Exports record which framing they used.
    eid = conn.execute(
        """insert into exports (clip_id, user_id, aspect, caption_style, watermark, credits_charged)
           values (%s, %s, '1:1', 'none', false, 0) returning id""",
        (clip["id"], user_id),
    ).fetchone()["id"]
    db.enqueue(conn, "render_export", {"exportId": str(eid)})
    while main.run_one(conn):
        pass
    export = conn.execute("select status, framing, error from exports where id = %s", (eid,)).fetchone()
    assert export["status"] == "done", export["error"]
    assert export["framing"] == "fit"


def test_import_from_link(env, tmp_path, monkeypatch):
    """A project made from a link: the worker downloads it, stores it, then carries on as for an upload."""
    import functools
    import threading
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

    from savieclip_worker import db, main

    monkeypatch.setenv("IMPORT_ALLOW_PRIVATE_HOSTS", "1")
    for var in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
        monkeypatch.delenv(var, raising=False)
    make_video(tmp_path / "service.mp4", seconds=60)
    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(tmp_path))
    handler.log_message = lambda *a: None
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"

    conn = db.connect()
    user_id = "u_" + uuid.uuid4().hex[:8]
    conn.execute("insert into users (id, name, email) values (%s, 'Test', %s)", (user_id, f"{user_id}@example.com"))
    conn.execute("insert into profiles (user_id) values (%s)", (user_id,))
    try:
        ids = {}
        for name, path in (("ok", "/service.mp4"), ("missing", "/nothing.mp4")):
            key = f"users/{user_id}/projects/{name}/source.mp4"
            ids[name] = conn.execute(
                """insert into projects (user_id, title, status, source_key, source_filename, source_size, source_url)
                   values (%s, %s, 'queued', %s, 'service.mp4', 0, %s) returning id""",
                (user_id, name, key, base + path),
            ).fetchone()["id"]
            db.enqueue(conn, "process_project", {"projectId": str(ids[name])})
        while main.run_one(conn):
            pass
    finally:
        httpd.shutdown()

    ok = conn.execute("select * from projects where id = %s", (ids["ok"],)).fetchone()
    assert ok["status"] == "ready", ok["error"]
    assert ok["source_size"] == (tmp_path / "service.mp4").stat().st_size
    assert (env / ok["source_key"]).read_bytes() == (tmp_path / "service.mp4").read_bytes()
    assert 59 < ok["duration_sec"] < 61

    missing = conn.execute("select * from projects where id = %s", (ids["missing"],)).fetchone()
    assert missing["status"] == "failed"
    assert "anyone with the link" in missing["error"]
