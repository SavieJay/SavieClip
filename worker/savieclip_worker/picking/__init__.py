"""Choosing clips from a transcript.

A picker proposes clips as sentence ranges with reasons. `finalize` then applies the same
rules to every picker's output, which is where the fixes for the most common complaints live:
- clips always start and end on whole sentences (no mid-sentence cuts),
- clips are stretched or trimmed to a sensible length by whole sentences,
- near-duplicates are merged (overlapping picks keep only the stronger one),
- a context check flags clips whose first words lean on what came before.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field

from ..chapters import SKIP_KINDS, Chapter, chapter_index, finalize_chapters, heuristic_chapters
from ..config import settings
from ..sentences import Sentence

log = logging.getLogger(__name__)

MIN_SECONDS = 15.0
MAX_SECONDS = 90.0
TARGET_SECONDS = 40.0


@dataclass
class Pick:
    start: int  # first sentence index
    end: int  # last sentence index, inclusive
    title: str
    hook: str
    payoff: str
    reason: str
    context_warning: str = ""
    picker: str = ""
    extra: dict = field(default_factory=dict)


def clip_count_for(duration: float) -> int:
    """About one candidate per three minutes of video, between 3 and 30."""
    return max(3, min(30, round(duration / 180)))


def span(sentences: list[Sentence], start: int, end: int) -> float:
    return sentences[end]["e"] - sentences[start]["s"]


# Opening words that usually point back at something said earlier.
_DEPENDENT_OPENERS = re.compile(
    r"^(and|but|so|because|or|then|also|that|this|these|those|it|it's|he|she|they|them|which|as i said|like i said)\b",
    re.IGNORECASE,
)


def context_check(sentences: list[Sentence], start: int) -> str:
    """Returns a warning when the clip opens mid-argument, or '' when it stands on its own."""
    first = sentences[start]["text"].strip()
    m = _DEPENDENT_OPENERS.match(first)
    if m:
        word = m.group(1).lower()
        return f'Starts with "{word}", which may point back to something said just before. Check it still makes sense on its own.'
    return ""


def finalize(
    picks: list[Pick],
    sentences: list[Sentence],
    *,
    min_seconds: float = MIN_SECONDS,
    max_seconds: float = MAX_SECONDS,
    limit: int | None = None,
) -> list[Pick]:
    n = len(sentences)
    if n == 0:
        return []
    kept: list[Pick] = []
    for p in picks:
        s, e = sorted((max(0, min(p.start, n - 1)), max(0, min(p.end, n - 1))))
        # Too short: add whole sentences after, then before.
        while span(sentences, s, e) < min_seconds and (e + 1 < n or s > 0):
            if e + 1 < n:
                e += 1
            else:
                s -= 1
        # Too long: drop whole sentences from the end.
        while span(sentences, s, e) > max_seconds and e > s:
            e -= 1
        if span(sentences, s, e) > max_seconds * 1.5:
            continue  # a single enormous run-on sentence; no clean cut exists
        if any(_overlap(sentences, s, e, k.start, k.end) > 0.5 for k in kept):
            continue
        p.start, p.end = s, e
        auto_warning = context_check(sentences, s)
        if not p.context_warning and auto_warning:
            p.context_warning = auto_warning
        kept.append(p)
        if limit and len(kept) >= limit:
            break
    return kept


def _overlap(sentences: list[Sentence], s1: int, e1: int, s2: int, e2: int) -> float:
    """Overlap as a fraction of the shorter clip."""
    a0, a1 = sentences[s1]["s"], sentences[e1]["e"]
    b0, b1 = sentences[s2]["s"], sentences[e2]["e"]
    inter = max(0.0, min(a1, b1) - max(a0, b0))
    shorter = max(0.001, min(a1 - a0, b1 - b0))
    return inter / shorter


def pick_clips(
    sentences: list[Sentence],
    *,
    duration: float,
    content_type: str,
    language: str,
    focus: str | None = None,
    avoid: list[tuple[int, int]] | None = None,
    chapters: list[Chapter] | None = None,
    within: int | None = None,
) -> tuple[list[Pick], list[Chapter]]:
    """Runs the best available picker, then `finalize`. Falls back to the heuristic picker
    if Claude is not configured or the request fails, so a project never ends up with no clips.

    With `chapters` None this is the first pass over the video: the chapters are worked out too
    and returned. `within` limits the picks to one chapter ("find clips in this chapter")."""
    first_pass = chapters is None
    count = 5 if (focus or within is not None) else clip_count_for(duration)
    span_ = None
    if within is not None and chapters and 0 <= within < len(chapters):
        span_ = (chapters[within].start, chapters[within].end)
    raw: list[Pick] = []
    found: list[Chapter] = []
    if settings.use_claude:
        try:
            from .claude import ClaudePicker

            raw, found = ClaudePicker().pick(
                sentences,
                count=count,
                content_type=content_type,
                language=language,
                focus=focus,
                chapters=first_pass,
                within=span_,
                within_title=chapters[within].title if span_ and chapters and within is not None else "",
            )
        except Exception:  # noqa: BLE001 - any failure falls back to the heuristic picker
            log.exception("Claude picker failed; using heuristic picker")
    if not raw:
        from .heuristic import heuristic_picks

        raw = heuristic_picks(sentences, count=count * (6 if span_ else 2), focus=focus)

    if first_pass:
        chapters = finalize_chapters(found, sentences) if found else heuristic_chapters(sentences, content_type)

    def inside(p: Pick) -> bool:
        return span_ is None or span_[0] <= (p.start + p.end) // 2 <= span_[1]

    def skipped(p: Pick) -> bool:
        k = chapter_index(chapters or [], p.start, p.end)
        return k is not None and chapters[k].kind in SKIP_KINDS

    # Treat clips that already exist as taken, so topic searches only add new moments.
    existing = [Pick(start=s, end=e, title="", hook="", payoff="", reason="") for s, e in (avoid or [])]
    merged = [p for p in finalize(existing + raw, sentences, limit=None) if p.title and inside(p)]
    if not focus and span_ is None:
        # Worship, announcements, offering and ad reads rarely make good clips; drop them unless that's all there is.
        merged = [p for p in merged if not skipped(p)] or merged
    return merged[:count], chapters or []
