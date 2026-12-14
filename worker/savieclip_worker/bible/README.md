# Bible text for scripture cards

| File | Translation | Licence |
|---|---|---|
| `kjv.json.gz` | King James Version (1769) | Public domain in most countries. In the UK the text is under Crown letters patent: check the terms before relying on it there |
| `bsb.json.gz` | Berean Standard Bible | Public domain (CC0) since 2023 |

Both come from [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases)
(MIT) and are rebuilt with `python scripts/build_bible.py KJV.json BSB.json`.

Format: a list of 66 books (Genesis to Revelation), each a list of chapters, each a list of
verse texts. A few BSB verses are empty, where modern translations leave out a verse found
only in later manuscripts; cards fall back to the KJV for those.
