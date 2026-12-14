"""Karaoke captions as an ASS subtitle file, burned in by ffmpeg/libass.

Words are grouped into short "pages" (a line or two). While a page is on screen, the word
being spoken is coloured and slightly enlarged, one subtitle event per word, so the
highlight follows the speaker exactly.
"""

from __future__ import annotations

from dataclasses import dataclass

from .sentences import Word


@dataclass(frozen=True)
class CaptionStyle:
    id: str
    label: str
    text_color: str  # #RRGGBB
    highlight_color: str
    outline_color: str
    uppercase: bool
    boxed: bool  # opaque box behind the text instead of an outline
    size: float  # font size as a fraction of the video's shorter side
    outline: float  # outline width as a fraction of the font size


@dataclass(frozen=True)
class Font:
    id: str
    label: str
    family: str  # the name libass looks up in the fonts folder


# All bundled with the worker (see fonts/README.md) and checked for Yoruba, Igbo and Hausa letters.
FONTS: dict[str, Font] = {
    "inter": Font("inter", "Inter", "Inter ExtraBold"),
    "montserrat": Font("montserrat", "Montserrat", "Montserrat ExtraBold"),
    "noto": Font("noto", "Noto Sans", "Noto Sans Bold"),
    "anton": Font("anton", "Anton", "Anton"),
    "fira": Font("fira", "Fira Sans", "Fira Sans ExtraBold"),
}

STYLES: dict[str, CaptionStyle] = {
    "bold": CaptionStyle("bold", "Bold", "#FFFFFF", "#FFD400", "#000000", True, False, 0.080, 0.075),
    "clean": CaptionStyle("clean", "Clean", "#FFFFFF", "#5BE3A8", "#111111", False, False, 0.066, 0.06),
    "boxed": CaptionStyle("boxed", "Boxed", "#FFFFFF", "#FF8A3D", "#101014", False, True, 0.064, 0.18),
}


END_CARD_SECONDS = 3.0
SCRIPTURE_SECONDS = 7.0  # how long a scripture card stays up, unless the next one or the end card comes first


def _ass_color(hex_color: str, alpha: int = 0) -> str:
    """#RRGGBB to ASS &HAABBGGRR."""
    h = hex_color.lstrip("#")
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha:02X}{b}{g}{r}".upper()


def _ts(seconds: float) -> str:
    seconds = max(0.0, seconds)
    cs = int(round(seconds * 100))
    h, cs = divmod(cs, 360000)
    m, cs = divmod(cs, 6000)
    s, cs = divmod(cs, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", " ")


def paginate(words: list[Word], max_chars: int, max_gap: float = 0.7) -> list[list[Word]]:
    """Groups words into caption pages. A page ends at a sentence end, a pause, or when it gets too long."""
    pages: list[list[Word]] = []
    page: list[Word] = []
    length = 0
    for i, w in enumerate(words):
        token = w["w"]
        if page and (length + 1 + len(token) > max_chars or w["s"] - page[-1]["e"] > max_gap):
            pages.append(page)
            page, length = [], 0
        page.append(w)
        length += len(token) + (1 if length else 0)
        if token.endswith((".", "?", "!")):
            pages.append(page)
            page, length = [], 0
    if page:
        pages.append(page)
    return pages


def build_ass(
    words: list[Word],
    *,
    width: int,
    height: int,
    style: CaptionStyle,
    font: str,
    clip_duration: float,
    position: str = "lower",
    text_color: str | None = None,
    highlight_color: str | None = None,
    end_card: str = "",
    watermark: str | None = None,
    watermark_corner: str = "top-right",
    scripture: list[dict] | None = None,
    logo_on_top: bool = False,
) -> str:
    """`words` are timed relative to the clip's start. Pass no words for a clip without captions.
    `scripture` cards ({"ref", "text", "at"}, timed like the words) show near the top of the frame."""
    vertical = height > width
    short_side = min(width, height)
    font_size = round(short_side * style.size * (1.0 if vertical else 0.8))
    outline = max(1, round(font_size * style.outline))
    middle = position == "middle"
    margin_v = 0 if middle else round(height * (0.24 if vertical else 0.08))
    align = 5 if middle else 2
    text = text_color or style.text_color
    end_size = round(short_side * 0.075)
    mark_align = 7 if watermark_corner == "top-left" else 9
    margin_h = round(width * 0.08)
    max_chars = 18 if vertical else 32
    card_size = round(short_side * (0.042 if vertical else 0.036))
    card_margin_h = round(width * (0.1 if vertical else 0.2))
    card_margin_v = round(height * ((0.16 if logo_on_top else 0.08) if vertical else (0.2 if logo_on_top else 0.07)))
    border_style = 3 if style.boxed else 1
    back = _ass_color(style.outline_color, 0x30) if style.boxed else _ass_color("#000000", 0xFF)

    lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}",
        f"PlayResY: {height}",
        "WrapStyle: 0",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Caption,{font},{font_size},{_ass_color(text)},{_ass_color(text)},"
        f"{_ass_color(style.outline_color)},{back},-1,0,0,0,100,100,0,0,{border_style},{outline},0,{align},{margin_h},{margin_h},{margin_v},1",
        f"Style: End,{font},{end_size},{_ass_color('#FFFFFF')},{_ass_color('#FFFFFF')},{_ass_color('#000000')},"
        f"{_ass_color('#000000', 0x60)},-1,0,0,0,100,100,0,0,3,{round(end_size * 0.45)},0,5,{margin_h},{margin_h},0,1",
        f"Style: Mark,{font},{max(14, round(short_side * 0.03))},{_ass_color('#FFFFFF', 0x40)},{_ass_color('#FFFFFF', 0x40)},"
        f"{_ass_color('#000000', 0x80)},{_ass_color('#000000', 0xFF)},-1,0,0,0,100,100,0,0,1,1,0,{mark_align},"
        f"{round(width * 0.04)},{round(width * 0.04)},{round(height * 0.03)},1",
        # BorderStyle 4 (libass 0.17+): one box behind the whole card rather than one per line.
        f"Style: Verse,{font},{card_size},{_ass_color('#FFFFFF')},{_ass_color('#FFFFFF')},{_ass_color('#14121C', 0xFF)},"
        f"{_ass_color('#14121C', 0x28)},0,0,0,0,100,100,0,0,4,{round(card_size * 0.6)},0,8,{card_margin_h},{card_margin_h},{card_margin_v},1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]

    highlight = _ass_color(highlight_color or style.highlight_color)
    # The end card takes over the last few seconds; captions stop where it starts.
    card_start = max(0.0, clip_duration - END_CARD_SECONDS) if end_card.strip() else clip_duration
    # Enlarging the active word looks good with an outline, but splits an opaque box into pieces.
    grow = "" if style.boxed else "\\fscx108\\fscy108"
    pages = paginate(words, max_chars)
    for p, page in enumerate(pages):
        page_end = page[-1]["e"] + 0.25
        if p + 1 < len(pages):
            page_end = min(page_end, pages[p + 1][0]["s"])
        page_end = min(page_end, card_start)
        tokens = [_escape(w["w"].upper() if style.uppercase else w["w"]) for w in page]
        for k, w in enumerate(page):
            start = w["s"]
            end = min(page[k + 1]["s"] if k + 1 < len(page) else page_end, card_start)
            if end <= start:
                continue
            parts = []
            for j, tok in enumerate(tokens):
                if j == k:
                    parts.append(f"{{\\c{highlight}{grow}}}{tok}{{\\r}}")
                else:
                    parts.append(tok)
            lines.append(f"Dialogue: 0,{_ts(start)},{_ts(end)},Caption,,0,0,0,,{' '.join(parts)}")

    cards = sorted((c for c in scripture or [] if c.get("text", "").strip()), key=lambda c: c["at"])
    for k, card in enumerate(cards):
        start = max(0.0, card["at"])
        end = min(start + SCRIPTURE_SECONDS, card_start, cards[k + 1]["at"] if k + 1 < len(cards) else clip_duration)
        if end - start < 2.0:
            continue
        ref = _escape(card["ref"].upper())
        lines.append(
            f"Dialogue: 3,{_ts(start)},{_ts(end)},Verse,,0,0,0,,{{\\fad(300,300)}}"
            f"{{\\b1\\c{highlight}\\fscx90\\fscy90}}{ref}{{\\r}}\\N{_escape(card['text'].strip())}"
        )

    if card_start < clip_duration:
        lines.append(
            f"Dialogue: 2,{_ts(card_start)},{_ts(clip_duration)},End,,0,0,0,,{{\\fad(250,0)}}{_escape(end_card.strip())}"
        )
    if watermark:
        lines.append(f"Dialogue: 1,{_ts(0)},{_ts(clip_duration)},Mark,,0,0,0,,{_escape(watermark)}")
    return "\n".join(lines) + "\n"
