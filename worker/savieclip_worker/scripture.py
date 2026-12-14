"""Scripture references in what was said, and the verse text for scripture cards.

Preachers say references many ways: "John 3:16", "John chapter 3 verse 16", "Romans 8, 28",
"First Corinthians thirteen verse four to seven". `find_references` turns timed words into
references with the moment each one was said; `verse_text` looks the words up in the
bundled translations (see bible/README.md).
"""

from __future__ import annotations

import bisect
import gzip
import json
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from .sentences import Word

BIBLE_DIR = Path(__file__).parent / "bible"
TRANSLATIONS = {"KJV": "King James Version", "BSB": "Berean Standard Bible"}
DEFAULT_TRANSLATION = "KJV"

# Canonical names in Bible order (index = position in the bundled files).
BOOKS = [
    "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth", "1 Samuel", "2 Samuel",
    "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs",
    "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel",
    "Amos", "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi",
    "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians",
    "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon",
    "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation",
]

# Spoken and written names (lower case) -> canonical name, or the base of a numbered book.
_ALIASES: dict[str, str] = {
    "genesis": "Genesis", "gen": "Genesis", "exodus": "Exodus", "exod": "Exodus", "leviticus": "Leviticus",
    "lev": "Leviticus", "numbers": "Numbers", "deuteronomy": "Deuteronomy", "deut": "Deuteronomy",
    "joshua": "Joshua", "josh": "Joshua", "judges": "Judges", "ruth": "Ruth", "samuel": "Samuel", "sam": "Samuel",
    "kings": "Kings", "chronicles": "Chronicles", "chron": "Chronicles", "ezra": "Ezra", "nehemiah": "Nehemiah",
    "neh": "Nehemiah", "esther": "Esther", "job": "Job", "psalms": "Psalms", "psalm": "Psalms", "ps": "Psalms",
    "psa": "Psalms", "proverbs": "Proverbs", "proverb": "Proverbs", "prov": "Proverbs", "ecclesiastes": "Ecclesiastes",
    "eccl": "Ecclesiastes", "song of solomon": "Song of Solomon", "song of songs": "Song of Solomon",
    "songs of solomon": "Song of Solomon", "isaiah": "Isaiah", "isa": "Isaiah", "jeremiah": "Jeremiah",
    "jer": "Jeremiah", "lamentations": "Lamentations", "lam": "Lamentations", "ezekiel": "Ezekiel",
    "ezek": "Ezekiel", "daniel": "Daniel", "dan": "Daniel", "hosea": "Hosea", "joel": "Joel", "amos": "Amos",
    "obadiah": "Obadiah", "jonah": "Jonah", "micah": "Micah", "nahum": "Nahum", "habakkuk": "Habakkuk",
    "hab": "Habakkuk", "zephaniah": "Zephaniah", "zeph": "Zephaniah", "haggai": "Haggai", "zechariah": "Zechariah",
    "zech": "Zechariah", "malachi": "Malachi", "mal": "Malachi", "matthew": "Matthew", "mathew": "Matthew",
    "matt": "Matthew", "mark": "Mark", "luke": "Luke", "john": "John", "acts": "Acts", "romans": "Romans",
    "rom": "Romans", "corinthians": "Corinthians", "cor": "Corinthians", "galatians": "Galatians",
    "gal": "Galatians", "ephesians": "Ephesians", "eph": "Ephesians", "philippians": "Philippians",
    "phillipians": "Philippians", "phil": "Philippians", "colossians": "Colossians", "col": "Colossians",
    "thessalonians": "Thessalonians", "thess": "Thessalonians", "timothy": "Timothy", "tim": "Timothy",
    "titus": "Titus", "philemon": "Philemon", "hebrews": "Hebrews", "heb": "Hebrews", "james": "James",
    "peter": "Peter", "pet": "Peter", "jude": "Jude", "revelation": "Revelation", "revelations": "Revelation",
    "rev": "Revelation",
}
_NUMBERED = {"Samuel", "Kings", "Chronicles", "Corinthians", "Thessalonians", "Timothy", "Peter"}
# Books whose names are also everyday names or words: only "3:16" or "verse" marks them as references.
_NEEDS_VERSE_WORD = {
    "Mark", "John", "Job", "Acts", "Numbers", "James", "Jude", "Ruth", "Joel", "Amos", "Daniel", "Titus", "Peter",
    "Timothy", "Luke", "Matthew", "Micah", "Jonah", "Esther", "Ezra", "Samuel", "Kings", "Judges", "Song of Solomon",
}

_ORDINALS = {"1": 1, "2": 2, "3": 3, "i": 1, "ii": 2, "iii": 3, "first": 1, "second": 2, "third": 3,
             "1st": 1, "2nd": 2, "3rd": 3, "one": 1, "two": 2, "three": 3}

_UNITS = {"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
          "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
          "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19}
_TENS = {"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}

MAX_VERSES = 4  # a card shows at most this many verses
MAX_CARD_CHARS = 280


@dataclass
class Reference:
    book: str  # canonical name
    chapter: int
    verse: int
    verse_end: int
    at: float  # when the reference was said, seconds (same timeline as the words given)

    @property
    def label(self) -> str:
        book = "Psalm" if self.book == "Psalms" else self.book
        tail = f"{self.verse}" if self.verse_end == self.verse else f"{self.verse}–{self.verse_end}"
        return f"{book} {self.chapter}:{tail}"


@cache
def _bible(translation: str) -> list[list[list[str]]]:
    with gzip.open(BIBLE_DIR / f"{translation.lower()}.json.gz", "rt", encoding="utf-8") as f:
        return json.load(f)


def _exists(book: str, chapter: int, verse: int) -> bool:
    chapters = _bible(DEFAULT_TRANSLATION)[BOOKS.index(book)]
    return 1 <= chapter <= len(chapters) and 1 <= verse <= len(chapters[chapter - 1])


def verse_text(ref: Reference, translation: str = DEFAULT_TRANSLATION) -> str:
    """The verses' words, shortened to fit a card. Falls back to the KJV for verses a translation leaves out."""
    book = BOOKS.index(ref.book)
    verses = []
    last = min(ref.verse_end, ref.verse + MAX_VERSES - 1)
    for v in range(ref.verse, last + 1):
        for t in (translation, DEFAULT_TRANSLATION):
            chapter = _bible(t)[book][ref.chapter - 1]
            if v <= len(chapter) and chapter[v - 1]:
                verses.append(chapter[v - 1])
                break
    text = " ".join(verses)
    return shorten(text + (" …" if last < ref.verse_end else ""))


def shorten(text: str, limit: int = MAX_CARD_CHARS) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    cut = text[: limit - 1].rsplit(" ", 1)[0].rstrip(",;:")
    return cut + "…"


# ---------------------------------------------------------------------------
# Finding references in speech


def _normalise(word: str) -> str:
    w = word.lower().replace("–", "-").replace("—", "-")
    w = re.sub(r"(?<=\d)\.(?=\d)", ":", w)  # "3.16" -> "3:16"
    w = re.sub(r"^[^\w]+|[^\w]+$", "", w)  # outer punctuation
    return w.replace("’s", "").replace("'s", "")


def _number_tokens(tokens: list[tuple[str, int]]) -> list[tuple[str, int]]:
    """Turns spelled-out numbers into digits: "one hundred and nineteen" -> "119", "twenty-three" -> "23".
    Two numbers said one after the other ("three sixteen") stay separate."""
    split: list[tuple[str, int]] = []
    for text, idx in tokens:
        parts = text.split("-")
        if len(parts) > 1 and all(p in _UNITS or p in _TENS for p in parts):
            split += [(p, idx) for p in parts]
        else:
            split.append((text, idx))
    tokens = split
    n = len(tokens)
    out: list[tuple[str, int]] = []
    k = 0
    while k < n:
        word = lambda j: tokens[j][0] if j < n else ""  # noqa: E731
        j, value, matched = k, 0, False
        if 1 <= _UNITS.get(word(j), 0) <= 9 and word(j + 1) == "hundred":
            value, j, matched = _UNITS[word(j)] * 100, j + 2, True
            if word(j) == "and" and (word(j + 1) in _UNITS or word(j + 1) in _TENS):
                j += 1
        if word(j) in _TENS:
            value, j, matched = value + _TENS[word(j)], j + 1, True
            if 1 <= _UNITS.get(word(j), 0) <= 9:
                value, j = value + _UNITS[word(j)], j + 1
        elif word(j) in _UNITS:
            value, j, matched = value + _UNITS[word(j)], j + 1, True
        if matched:
            out.append((str(value), tokens[k][1]))
            k = j
        else:
            out.append(tokens[k])
            k += 1
    return out


def _book_pattern() -> str:
    names = sorted(_ALIASES, key=len, reverse=True)
    return "|".join(re.escape(n).replace(r"\ ", r"\s+") for n in names)


_REF = re.compile(
    r"(?<![\w:])"
    r"(?:(?P<num>1st|2nd|3rd|first|second|third|one|two|three|iii|ii|i|1|2|3)\s+)?"
    rf"(?P<book>{_book_pattern()})\s+"
    r"(?:chapter\s+)?(?P<ch>\d{1,3})"
    r"(?P<sep>\s*:\s*|\s+(?:,\s+)?(?:verses?|vs|v)\s+|\s+,\s+)"
    r"(?P<v1>\d{1,3})"
    r"(?:\s*(?:-|to|through|thru|and)\s*(?P<v2>\d{1,3})(?!\s*:)"
    rf"(?!\s+(?:{_book_pattern()})(?!\w)))?"
    r"(?![\w:])"
)


def find_references(words: list[Word]) -> list[Reference]:
    """References in the order they were said, each counted once."""
    tokens: list[tuple[str, int]] = []
    for i, w in enumerate(words):
        if n := _normalise(w["w"]):
            tokens.append((n, i))
        if w["w"].rstrip().endswith(","):  # "Romans 8, 28": the comma separates chapter and verse
            tokens.append((",", i))
    # Split "3:16" style tokens stay whole; spelled-out numbers become digits.
    tokens = _number_tokens(tokens)
    text_parts, starts = [], []
    pos = 0
    for t, _ in tokens:
        starts.append(pos)
        text_parts.append(t)
        pos += len(t) + 1
    text = " ".join(text_parts)

    found: list[Reference] = []
    seen: set[str] = set()
    for m in _REF.finditer(text):
        base = _ALIASES[re.sub(r"\s+", " ", m.group("book"))]
        sep = m.group("sep").strip()
        said_verse = sep.startswith(":") or bool(re.search(r"verse|vs|v", sep))
        if base in _NEEDS_VERSE_WORD and not said_verse:
            continue
        num = _ORDINALS.get(m.group("num") or "")
        if base in _NUMBERED or (base == "John" and num):
            candidates = [f"{num} {base}"] if num else [f"1 {base}", f"2 {base}"]
        else:
            candidates = [base]
        chapter, v1 = int(m.group("ch")), int(m.group("v1"))
        v2 = int(m.group("v2")) if m.group("v2") else v1
        if v2 < v1 or v2 - v1 > 30:
            v2 = v1
        book = next((b for b in candidates if b in BOOKS and _exists(b, chapter, v1)), None)
        if book is None:
            continue
        while v2 > v1 and not _exists(book, chapter, v2):
            v2 -= 1
        ref = Reference(book, chapter, v1, v2, at=0.0)
        if ref.label in seen:
            continue
        seen.add(ref.label)
        start_char = m.start() if m.group("num") and book[0].isdigit() else m.start("book")
        token = bisect.bisect_right(starts, start_char) - 1
        ref.at = float(words[tokens[token][1]]["s"])
        found.append(ref)
    return found


def cards_for(
    words: list[Word],
    *,
    translation: str = DEFAULT_TRANSLATION,
    hidden: set[str] | None = None,
    custom: dict[str, str] | None = None,
) -> list[dict]:
    """Scripture cards for a clip: words timed from the clip's start. Each card has the reference,
    its text in every bundled translation, and the text to show."""
    hidden = hidden or set()
    custom = custom or {}
    out = []
    for ref in find_references(words):
        texts = {t: verse_text(ref, t) for t in TRANSLATIONS}
        out.append(
            {
                "ref": ref.label,
                "at": round(ref.at, 2),
                "texts": texts,
                "show": ref.label not in hidden,
                "text": shorten(custom[ref.label]) if custom.get(ref.label, "").strip() else texts.get(translation, texts[DEFAULT_TRANSLATION]),
            }
        )
    return out
