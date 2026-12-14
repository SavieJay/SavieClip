"""Chapters: the parts of a video a viewer would see in a table of contents.

A church service splits into worship, prayer, readings, the sermon and its points, the altar
call, announcements, offering and testimonies; a podcast into its intro, topics, ad reads and
outro. Claude proposes chapters alongside its clip picks; without Claude a simple splitter
uses pauses and a few tell-tale phrases. Either way `finalize_chapters` makes them contiguous
and cover the whole transcript.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from .sentences import Sentence

KINDS = {
    "worship": "Worship",
    "prayer": "Prayer",
    "reading": "Scripture reading",
    "teaching": "Teaching",
    "story": "Story",
    "altar_call": "Altar call",
    "testimony": "Testimony",
    "announcements": "Announcements",
    "offering": "Offering",
    "intro": "Intro",
    "discussion": "Discussion",
    "ad": "Ad read",
    "outro": "Outro",
    "other": "Other",
}
# Clips are not picked from these unless the user asks for them by topic or chapter.
SKIP_KINDS = {"worship", "announcements", "offering", "ad"}

MIN_SECONDS = 30.0  # a shorter chapter is folded into the one before it
TARGET_SECONDS = 8 * 60.0  # the heuristic splitter aims for parts about this long


@dataclass
class Chapter:
    start: int  # first sentence index
    end: int  # last sentence index, inclusive
    title: str
    kind: str
    summary: str = ""

    def to_json(self, sentences: list[Sentence]) -> dict:
        return {
            "start_sentence": self.start,
            "end_sentence": self.end,
            "start_sec": sentences[self.start]["s"],
            "end_sec": sentences[self.end]["e"],
            "title": self.title,
            "kind": self.kind,
            "summary": self.summary,
        }


def finalize_chapters(raw: list[Chapter], sentences: list[Sentence]) -> list[Chapter]:
    """Sorted, contiguous chapters covering every sentence; tiny ones merged into their neighbour."""
    n = len(sentences)
    if n == 0:
        return []
    by_start: dict[int, Chapter] = {}
    for c in raw:
        s = max(0, min(int(c.start), n - 1))
        kind = c.kind if c.kind in KINDS else "other"
        title = re.sub(r"\s+", " ", c.title).strip()[:80] or KINDS[kind]
        by_start.setdefault(s, Chapter(s, s, title, kind, c.summary.strip()[:300]))
    chapters = [by_start[s] for s in sorted(by_start)]
    if not chapters:
        return [Chapter(0, n - 1, "Full video", "other")]
    chapters[0].start = 0
    for a, b in zip(chapters, chapters[1:]):
        a.end = b.start - 1
    chapters[-1].end = n - 1

    merged: list[Chapter] = []
    for c in chapters:
        length = sentences[c.end]["e"] - sentences[c.start]["s"]
        if merged and length < MIN_SECONDS:
            merged[-1].end = c.end
        else:
            merged.append(c)
    # A short first chapter can't merge backwards: fold it into the next one instead.
    if len(merged) > 1 and sentences[merged[0].end]["e"] - sentences[0]["s"] < MIN_SECONDS:
        merged[1].start = 0
        merged.pop(0)
    return merged


_KIND_PHRASES = [
    ("prayer", re.compile(r"\b(let us pray|let's pray|bow (your|our) heads?|in jesus'? name|heavenly father|father,? we thank you)\b", re.I)),
    ("offering", re.compile(r"\b(offering|tithes?|seed of faith|give generously|bank details|account number)\b", re.I)),
    ("announcements", re.compile(r"\b(announcements?|next (sunday|week)|this week'?s events|programme|program for)\b", re.I)),
    ("altar_call", re.compile(r"\b(altar call|give your life to (christ|jesus)|accept jesus|raise your hands? if you)\b", re.I)),
    ("reading", re.compile(r"\b(turn (with me )?to|open your bibles?|read (with me|from|it)|the (bible|scripture) says)\b", re.I)),
    ("testimony", re.compile(r"\b(testimony|testify|i want to thank god for)\b", re.I)),
    ("ad", re.compile(r"\b(sponsored by|our sponsor|promo code|discount code|use the code)\b", re.I)),
]


def _guess_kind(text: str, content_type: str) -> str:
    best, hits = "teaching" if content_type == "sermon" else "discussion", 1
    for kind, pattern in _KIND_PHRASES:
        n = len(pattern.findall(text))
        if n > hits:
            best, hits = kind, n
    return best


def heuristic_chapters(sentences: list[Sentence], content_type: str = "other") -> list[Chapter]:
    """Splits at the longest pause near every TARGET_SECONDS, then guesses each part's kind from its words."""
    n = len(sentences)
    if n == 0:
        return []
    cuts = [0]
    while True:
        start = cuts[-1]
        t0 = sentences[start]["s"]
        window = [i for i in range(start + 1, n) if TARGET_SECONDS * 0.6 <= sentences[i]["s"] - t0 <= TARGET_SECONDS * 1.4]
        if not window or sentences[-1]["e"] - t0 < TARGET_SECONDS * 1.4:
            break
        cuts.append(max(window, key=lambda i: sentences[i]["s"] - sentences[i - 1]["e"]))
    chapters = []
    for k, s in enumerate(cuts):
        e = cuts[k + 1] - 1 if k + 1 < len(cuts) else n - 1
        text = " ".join(x["text"] for x in sentences[s : e + 1])
        kind = _guess_kind(text, content_type)
        title = KINDS[kind] if kind not in ("teaching", "discussion") else f"Part {k + 1}"
        chapters.append(Chapter(s, e, title, kind))
    return finalize_chapters(chapters, sentences)


def chapter_index(chapters: list[Chapter], start: int, end: int) -> int | None:
    """The chapter a clip belongs to: the one holding its middle sentence."""
    middle = (start + end) // 2
    for k, c in enumerate(chapters):
        if c.start <= middle <= c.end:
            return k
    return None
