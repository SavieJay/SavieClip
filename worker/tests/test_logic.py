from savieclip_worker.captions import STYLES, _ass_color, build_ass, paginate
from savieclip_worker.picking import Pick, context_check, finalize
from savieclip_worker.picking.heuristic import heuristic_picks
from savieclip_worker.render import center_crop, clip_words, output_size
from savieclip_worker.sentences import Word, build_sentences
from savieclip_worker.transcribe.fake import FakeTranscriber
from savieclip_worker.transcribe.openai_compat import punctuate


def words_from(text: str, pace: float = 0.4, gap_after_sentence: float = 0.3) -> list[Word]:
    out, t = [], 0.0
    for tok in text.split():
        out.append(Word(w=tok, s=round(t, 3), e=round(t + pace * 0.9, 3)))
        t += pace + (gap_after_sentence if tok.endswith((".", "?", "!")) else 0)
    return out


# --- sentences ---------------------------------------------------------------


def test_sentences_split_on_punctuation_and_keep_indices():
    s = build_sentences(words_from("Hello there. How are you? I am fine!"))
    assert [x["text"] for x in s] == ["Hello there.", "How are you?", "I am fine!"]
    assert [x["i"] for x in s] == [0, 1, 2]
    assert s[1]["w0"] == 2 and s[1]["w1"] == 4


def test_sentences_do_not_split_on_abbreviations():
    s = build_sentences(words_from("Dr. Ade spoke at St. Paul's today."))
    assert len(s) == 1


def test_sentences_split_on_long_pause_without_punctuation():
    w = words_from("first part here second part here")
    for x in w[3:]:
        x["s"] += 2
        x["e"] += 2
    assert len(build_sentences(w)) == 2


def test_long_run_on_breaks_at_a_comma():
    text = " ".join(["word"] * 30) + ", " + " ".join(["more"] * 30)
    s = build_sentences(words_from(text), max_words=45)
    assert s[0]["text"].endswith("word,")


# --- picking -----------------------------------------------------------------


def sample_sentences():
    return build_sentences(FakeTranscriber().transcribe(None, 600, "en", [], lambda *_: None))


def test_finalize_snaps_to_whole_sentences_and_respects_length():
    sents = sample_sentences()
    picks = finalize([Pick(0, 0, "t", "h", "p", "r")], sents, min_seconds=15, max_seconds=90)
    p = picks[0]
    dur = sents[p.end]["e"] - sents[p.start]["s"]
    assert 15 <= dur <= 90


def test_finalize_trims_overlong_clips_by_whole_sentences():
    sents = sample_sentences()
    picks = finalize([Pick(0, len(sents) - 1, "t", "h", "p", "r")], sents, max_seconds=60)
    assert sents[picks[0].end]["e"] - sents[picks[0].start]["s"] <= 60


def test_finalize_drops_near_duplicates():
    sents = sample_sentences()
    picks = finalize([Pick(5, 12, "a", "", "", ""), Pick(6, 12, "b", "", "", ""), Pick(30, 38, "c", "", "", "")], sents)
    assert [p.title for p in picks] == ["a", "c"]


def test_context_check_flags_dependent_openers():
    sents = build_sentences(words_from("So that is why we pray. Prayer changes things."))
    assert "so" in context_check(sents, 0).lower()
    assert context_check(sents, 1) == ""


def test_heuristic_picks_are_non_overlapping_with_reasons():
    sents = sample_sentences()
    picks = finalize(heuristic_picks(sents, count=6), sents)
    assert len(picks) >= 3
    spans = sorted((p.start, p.end) for p in picks)
    for (a0, a1), (b0, b1) in zip(spans, spans[1:]):
        assert a1 < b0
    assert all(p.reason and p.title for p in picks)


def test_heuristic_focus_prefers_matching_moments():
    sents = sample_sentences()
    picks = heuristic_picks(sents, count=1, focus="seed soil")
    body = " ".join(s["text"] for s in sents[picks[0].start : picks[0].end + 1]).lower()
    assert "seed" in body or "soil" in body


# --- transcription -------------------------------------------------------------


def test_punctuate_copies_segment_punctuation_onto_words():
    raw = [Word(w="hello", s=0, e=0.5), Word(w="world", s=0.5, e=1), Word(w="how", s=1.2, e=1.4), Word(w="are", s=1.4, e=1.6)]
    out = punctuate(raw, "Hello, world. How are")
    assert [w["w"] for w in out] == ["Hello,", "world.", "How", "are"]
    assert out[1]["s"] == 0.5


def test_punctuate_tolerates_mismatches():
    raw = [Word(w="i", s=0, e=1), Word(w="have", s=1, e=2), Word(w="2", s=2, e=3), Word(w="kids", s=3, e=4)]
    out = punctuate(raw, "I have two kids.")
    assert out[-1]["w"] == "kids."


# --- captions and render ------------------------------------------------------


def test_ass_color_is_bgr():
    assert _ass_color("#FFD400") == "&H0000D4FF"


def test_pages_break_at_sentence_end_and_length():
    pages = paginate(words_from("This is short. And this one is a much longer caption line"), max_chars=18)
    assert " ".join(w["w"] for w in pages[0]) == "This is short."
    assert all(len(" ".join(w["w"] for w in p)) <= 18 or len(p) == 1 for p in pages)


def test_build_ass_highlights_one_word_per_event():
    ass = build_ass(words_from("Hold on to that."), width=1080, height=1920, style=STYLES["bold"], font="Inter", clip_duration=3, watermark="Made with SavieClip")
    events = [l for l in ass.splitlines() if l.startswith("Dialogue: 0")]
    assert len(events) == 4
    assert all(e.count("\\c&H") == 1 for e in events)
    assert "HOLD" in events[0]  # bold style is uppercase
    assert "Made with SavieClip" in ass


def test_output_sizes_and_crop():
    assert output_size("9:16", 1080) == (1080, 1920)
    assert output_size("16:9", 1080) == (1920, 1080)
    assert output_size("1:1", 1080) == (1080, 1080)
    assert output_size("9:16", 360) == (360, 640)
    w, h, x, y = center_crop(1920, 1080, "9:16")
    assert (h, y) == (1080, 0) and abs(w / h - 9 / 16) < 0.01 and x == (1920 - w) // 2


def test_clip_words_are_retimed_from_zero():
    w = clip_words(words_from("a b c d e f"), 0.8, 2.0)
    assert w[0]["s"] == 0.0 and all(x["e"] <= 1.2 for x in w)


# --- Stage 5: scripture and chapters ---------------------------------------------------------


def _timed(text: str) -> list[dict]:
    return [{"w": w, "s": i * 0.5, "e": i * 0.5 + 0.4} for i, w in enumerate(text.split())]


def test_scripture_references_in_the_ways_people_say_them():
    from savieclip_worker.scripture import find_references

    cases = {
        "Turn with me to John 3:16, for God so loved": ["John 3:16"],
        "Open your Bibles to Romans 8, 28 and read": ["Romans 8:28"],
        "First Corinthians thirteen verse four to seven": ["1 Corinthians 13:4–7"],
        "John chapter three verse sixteen": ["John 3:16"],
        "Psalms one hundred and nineteen verse one hundred and five": ["Psalm 119:105"],
        "Second Timothy 1:7 and 2 Peter 3.9 and 1 John 1:9": ["2 Timothy 1:7", "2 Peter 3:9", "1 John 1:9"],
        "Ephesians 2 verses 8 and 9 say": ["Ephesians 2:8–9"],
        # Names and numbers that are not references.
        "I met John 3 times. Mark 10 people came. Mark 4, 5 and 6 people": [],
        # Chapters and verses that don't exist.
        "Jude 4:2 and Psalm 151:1": [],
    }
    for text, expected in cases.items():
        assert [r.label for r in find_references(_timed(text))] == expected, text


def test_scripture_reference_time_is_when_the_book_is_said():
    from savieclip_worker.scripture import find_references

    [ref] = find_references(_timed("so as it says in Second Timothy 1:7 God gave"))
    assert ref.at == 5 * 0.5  # "Second"


def test_scripture_cards_translation_wording_and_hiding():
    from savieclip_worker.scripture import cards_for

    words = _timed("John 3:16 and Romans 8:28")
    cards = cards_for(words, translation="BSB", hidden={"Romans 8:28"}, custom={"John 3:16": "God loved the world."})
    assert [(c["ref"], c["show"]) for c in cards] == [("John 3:16", True), ("Romans 8:28", False)]
    assert cards[0]["text"] == "God loved the world."
    assert "begotten" in cards[0]["texts"]["KJV"] and "one and only" in cards[0]["texts"]["BSB"]
    assert cards[1]["text"] == cards[1]["texts"]["BSB"]


def test_long_passages_are_shortened_for_the_card():
    from savieclip_worker.scripture import MAX_CARD_CHARS, cards_for

    [card] = cards_for(_timed("Read Psalm 119:1-20 with me"))
    assert card["ref"] == "Psalm 119:1–20"
    assert len(card["text"]) <= MAX_CARD_CHARS and card["text"].endswith("…")


def test_scripture_card_is_drawn_near_the_top_and_gives_way_to_the_end_card():
    ass = build_ass(
        words_from("For God so loved."), width=1080, height=1920, style=STYLES["bold"], font="Inter", clip_duration=12,
        end_card="Follow us", scripture=[{"ref": "John 3:16", "text": "For God so loved the world", "at": 6.0}],
    )
    [line] = [l for l in ass.splitlines() if l.startswith("Dialogue: 3,")]
    assert line.startswith("Dialogue: 3,0:00:06.00,0:00:09.00,Verse")  # cut where the 3 s end card starts
    assert "JOHN 3:16" in line and "For God so loved the world" in line
    style = next(l for l in ass.splitlines() if l.startswith("Style: Verse"))
    assert style.split(",")[18] == "8"  # top centre


def _sentences(n: int, seconds: float = 20.0, text: str = "We keep going.") -> list[dict]:
    return [{"i": i, "s": i * seconds, "e": i * seconds + seconds - 1, "w0": i, "w1": i, "text": text} for i in range(n)]


def test_chapters_are_contiguous_and_tiny_ones_merge():
    from savieclip_worker.chapters import Chapter, finalize_chapters

    sents = _sentences(30)
    raw = [Chapter(10, 10, "Sermon", "teaching"), Chapter(3, 3, "Prayer", "prayer"), Chapter(22, 22, "Blip", "other"),
           Chapter(3, 3, "Duplicate", "prayer"), Chapter(23, 23, "Altar call", "altar_call"), Chapter(40, 40, "Past the end", "bogus")]
    chapters = finalize_chapters(raw, sents)
    # The first chapter starts the video; the 20 s ones fold into the chapter before them.
    assert [(c.start, c.end, c.title, c.kind) for c in chapters] == [
        (0, 9, "Prayer", "prayer"), (10, 22, "Sermon", "teaching"), (23, 29, "Altar call", "altar_call"),
    ]


def test_heuristic_chapters_split_long_videos_and_spot_prayer():
    from savieclip_worker.chapters import heuristic_chapters

    sents = _sentences(150)  # 50 minutes
    for s in sents[:15]:
        s["text"] = "Let us pray. Heavenly Father, we thank you. In Jesus name."
    chapters = heuristic_chapters(sents, "sermon")
    assert 4 <= len(chapters) <= 9
    assert chapters[0].kind == "prayer" and chapters[0].title == "Prayer"
    assert chapters[1].kind == "teaching" and chapters[1].title == "Part 2"


def test_picks_skip_announcements_and_stay_inside_a_chosen_chapter(monkeypatch):
    from savieclip_worker import picking
    from savieclip_worker.chapters import Chapter

    monkeypatch.setattr(type(picking.settings), "use_claude", property(lambda self: False), raising=False)
    sents = _sentences(60, seconds=10.0, text="Why does this matter? Because it changes everything.")
    chapters = [Chapter(0, 19, "Announcements", "announcements"), Chapter(20, 39, "Sermon", "teaching"), Chapter(40, 59, "Close", "teaching")]
    picks, _ = picking.pick_clips(sents, duration=600, content_type="sermon", language="en", chapters=chapters)
    assert picks and all((p.start + p.end) // 2 >= 20 for p in picks)
    inside, _ = picking.pick_clips(sents, duration=600, content_type="sermon", language="en", chapters=chapters, within=2)
    assert inside and all(40 <= (p.start + p.end) // 2 <= 59 for p in inside)
