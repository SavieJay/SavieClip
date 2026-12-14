"""A picker that needs no AI service. Used when no Anthropic key is set, or as a fallback.

It scores sentence windows on simple signals (a question or strong opener at the start,
a clean ending, a steady speaking pace) and explains each pick from those signals.
"""

from __future__ import annotations

import re

from ..sentences import Sentence
from . import MAX_SECONDS, MIN_SECONDS, TARGET_SECONDS, Pick, span

_HOOK_PHRASES = re.compile(
    r"\b(why|how|what if|the truth|nobody|never|secret|mistake|here is|here's|let me tell you|imagine|"
    r"listen|remember this|the reason|stop|most people|number one|first)\b",
    re.IGNORECASE,
)
_PAYOFF_PHRASES = re.compile(
    r"\b(that's why|that is why|so remember|the lesson|this is what|changes everything|the point is|in the end|"
    r"that's the|that is the)\b",
    re.IGNORECASE,
)
_WEAK_OPENERS = re.compile(r"^(and|but|so|because|or|then|um|uh|also)\b", re.IGNORECASE)


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z']+", text.lower()) if len(w) > 2}


def _score(sentences: list[Sentence], s: int, e: int, focus_words: set[str]) -> tuple[float, list[str]]:
    first = sentences[s]["text"]
    last = sentences[e]["text"]
    body = " ".join(x["text"] for x in sentences[s : e + 1])
    score, notes = 0.0, []

    if first.rstrip().endswith("?"):
        score += 3
        notes.append("opens with a question")
    elif _HOOK_PHRASES.search(first):
        score += 2
        notes.append("opens with a strong line")
    if _WEAK_OPENERS.match(first):
        score -= 2.5
    if _PAYOFF_PHRASES.search(body) or last.rstrip().endswith("!"):
        score += 1.5
        notes.append("lands on a clear takeaway")
    if re.search(r"\b(story|when i|i remember|one day)\b", body, re.IGNORECASE):
        score += 1
        notes.append("tells a short story")
    if re.search(r"\b(number (one|two|three)|first|second|third)\b", body, re.IGNORECASE):
        score += 0.5
        notes.append("gives a simple list")

    dur = span(sentences, s, e)
    words = len(body.split())
    pace = words / max(dur, 1)
    if 2.0 <= pace <= 3.6:
        score += 0.5
    score -= abs(dur - TARGET_SECONDS) / 40

    if focus_words:
        hits = len(focus_words & _words(body))
        score += 4 * hits / len(focus_words)
        if hits:
            notes.append("matches your search")
    return score, notes


def heuristic_picks(sentences: list[Sentence], *, count: int, focus: str | None = None) -> list[Pick]:
    focus_words = _words(focus or "")
    n = len(sentences)
    candidates: list[tuple[float, int, int, list[str]]] = []
    for s in range(n):
        e = s
        while e + 1 < n and span(sentences, s, e) < TARGET_SECONDS:
            e += 1
        if span(sentences, s, e) < MIN_SECONDS or span(sentences, s, e) > MAX_SECONDS:
            continue
        score, notes = _score(sentences, s, e, focus_words)
        candidates.append((score, s, e, notes))
    candidates.sort(key=lambda c: -c[0])

    picks: list[Pick] = []
    taken: list[tuple[int, int]] = []
    for score, s, e, notes in candidates:
        if any(not (e < a or s > b) for a, b in taken):
            continue
        taken.append((s, e))
        first = sentences[s]["text"].strip()
        last = sentences[e]["text"].strip()
        reason = ("Picked because it " + ", ".join(notes) + ".") if notes else "A complete, self-contained passage."
        picks.append(
            Pick(
                start=s,
                end=e,
                title=_title(first),
                hook=first,
                payoff=last,
                reason=reason,
                picker="heuristic",
            )
        )
        if len(picks) >= count:
            break
    return picks


def _title(sentence: str) -> str:
    words = sentence.rstrip(".!?").split()
    title = " ".join(words[:9])
    return title + ("…" if len(words) > 9 else "")
