"""Turns timed words into sentences. Every clip starts and ends on a sentence boundary,
so this is what keeps clips from cutting someone off mid-thought."""

from __future__ import annotations

import re
from typing import TypedDict


class Word(TypedDict, total=False):
    w: str  # the word as spoken, with any punctuation attached
    s: float  # start, seconds
    e: float  # end, seconds
    c: float  # confidence 0..1, when the provider gives one


class Sentence(TypedDict):
    i: int
    s: float
    e: float
    w0: int  # index of first word
    w1: int  # index of last word (inclusive)
    text: str


_END = re.compile(r"[.!?…]+[\"'”’)\]]*$")
_ABBREVIATIONS = {
    "mr.", "mrs.", "ms.", "dr.", "st.", "rev.", "pst.", "prof.", "sr.", "jr.", "vs.", "etc.", "e.g.", "i.e.",
    "gen.", "ex.", "lev.", "num.", "deut.", "matt.", "rom.", "cor.", "gal.", "eph.", "phil.", "col.", "heb.", "rev.",
}


def _ends_sentence(word: str) -> bool:
    return bool(_END.search(word)) and word.lower() not in _ABBREVIATIONS


def build_sentences(words: list[Word], *, pause: float = 1.2, max_words: int = 45) -> list[Sentence]:
    """Splits on end punctuation or a long pause. Very long run-ons are split at a comma when possible."""
    sentences: list[Sentence] = []
    start = 0
    n = len(words)
    i = 0
    while i < n:
        w = words[i]
        last = i == n - 1
        end_here = last or _ends_sentence(w["w"]) or (words[i + 1]["s"] - w["e"] >= pause)
        if not end_here and i - start + 1 >= max_words:
            # Prefer breaking after the latest comma in the back two-thirds of the run.
            cut = i
            for j in range(i, start + max_words // 3, -1):
                if words[j]["w"].endswith((",", ";", ":")):
                    cut = j
                    break
            i = cut
            end_here = True
        if end_here:
            chunk = words[start : i + 1]
            sentences.append(
                Sentence(
                    i=len(sentences),
                    s=chunk[0]["s"],
                    e=chunk[-1]["e"],
                    w0=start,
                    w1=i,
                    text=" ".join(x["w"] for x in chunk),
                )
            )
            start = i + 1
        i += 1
    return sentences
