"""Builds the compact Bible files the worker bundles for scripture cards.

Source: scrollmapper/bible_databases (MIT), formats/json/<ID>.json. Download those files,
then run:  python scripts/build_bible.py KJV.json BSB.json

Output: savieclip_worker/bible/<id>.json.gz, a list of 66 books (Genesis to Revelation),
each a list of chapters, each a list of verse texts.
"""

from __future__ import annotations

import gzip
import json
import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "savieclip_worker" / "bible"


def clean(text: str) -> str:
    # The KJV marks words the translators added with [brackets]; keep the words, drop the marks.
    text = re.sub(r"\[([^\]]*)\]", r"\1", text)
    # Psalm 119's acrostic headings ("א ALEPH.") are not part of the verse.
    text = re.sub(r"^[\u0590-\u05FF]+\s+[A-Z]+\.\s*", "", text)
    return re.sub(r"\s+", " ", text).strip()


def main(paths: list[str]) -> None:
    for path in paths:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        books = data["books"]
        if len(books) != 66:
            raise SystemExit(f"{path}: expected 66 books, found {len(books)}")
        compact = []
        for book in books:
            chapters = []
            for n, ch in enumerate(book["chapters"], start=1):
                if ch["chapter"] != n:
                    raise SystemExit(f"{path}: {book['name']} chapters out of order")
                verses = [""] * max(v["verse"] for v in ch["verses"])
                for v in ch["verses"]:
                    verses[v["verse"] - 1] = clean(v["text"])
                chapters.append(verses)
            compact.append(chapters)
        name = Path(path).stem.lower()
        dest = OUT / f"{name}.json.gz"
        with gzip.open(dest, "wt", encoding="utf-8", compresslevel=9) as f:
            json.dump(compact, f, ensure_ascii=False, separators=(",", ":"))
        print(f"{dest.name}: {dest.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1:])
