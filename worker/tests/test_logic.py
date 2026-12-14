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
