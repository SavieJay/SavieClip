"""Cuts a clip out of the source video, reframes it and burns in captions."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from .captions import STYLES, build_ass
from .config import settings
from .media import run
from .sentences import Word

ASPECTS = {"9:16": (9, 16), "1:1": (1, 1), "16:9": (16, 9)}

# A little room either side so the first and last syllables are never clipped.
PAD_BEFORE = 0.15
PAD_AFTER = 0.35


@dataclass
class RenderSpec:
    start: float
    end: float
    aspect: str = "9:16"
    short_side: int = 1080  # 1080 for exports ("1080p"), 360 for previews
    caption_style: str = "bold"
    watermark: bool = False
    crf: int = 20


def output_size(aspect: str, short_side: int) -> tuple[int, int]:
    aw, ah = ASPECTS[aspect]
    if aw >= ah:
        w, h = round(short_side * aw / ah), short_side
    else:
        w, h = short_side, round(short_side * ah / aw)
    return w - w % 2, h - h % 2


def center_crop(src_w: int, src_h: int, aspect: str) -> tuple[int, int, int, int]:
    """Largest centred crop of the source with the target aspect ratio: (w, h, x, y).
    Face-tracked framing replaces this in a later release."""
    aw, ah = ASPECTS[aspect]
    target = aw / ah
    if src_w / src_h > target:
        h = src_h
        w = int(h * target)
    else:
        w = src_w
        h = int(w / target)
    w -= w % 2
    h -= h % 2
    return w, h, (src_w - w) // 2, (src_h - h) // 2


def clip_words(words: list[Word], start: float, end: float) -> list[Word]:
    """Words inside [start, end], re-timed so the clip starts at 0."""
    out: list[Word] = []
    for w in words:
        if w["e"] <= start or w["s"] >= end:
            continue
        out.append(Word(w=w["w"], s=max(0.0, w["s"] - start), e=min(end, w["e"]) - start))
    return out


def render_clip(
    source: Path,
    dest: Path,
    *,
    words: list[Word],
    spec: RenderSpec,
    src_w: int,
    src_h: int,
    duration: float,
    workdir: Path,
) -> Path:
    start = max(0.0, spec.start - PAD_BEFORE)
    end = min(duration, spec.end + PAD_AFTER)
    length = end - start
    out_w, out_h = output_size(spec.aspect, spec.short_side)
    cw, ch, cx, cy = center_crop(src_w, src_h, spec.aspect)

    ass = build_ass(
        clip_words(words, start, end),
        width=out_w,
        height=out_h,
        style=STYLES.get(spec.caption_style, STYLES["bold"]),
        font=settings.caption_font,
        clip_duration=length,
        watermark="Made with SavieClip" if spec.watermark else None,
    )
    ass_path = workdir / f"{dest.stem}.ass"
    ass_path.write_text(ass, encoding="utf-8")

    vf = (
        f"crop={cw}:{ch}:{cx}:{cy},scale={out_w}:{out_h}:flags=lanczos,setsar=1,"
        f"subtitles=filename='{_filter_escape(ass_path)}'"
    )
    run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{start:.3f}", "-i", str(source), "-t", f"{length:.3f}",
            "-vf", vf,
            "-c:v", "libx264", "-preset", "veryfast", "-crf", str(spec.crf), "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "160k" if spec.short_side >= 720 else "96k", "-ac", "2",
            "-movflags", "+faststart",
            str(dest),
        ]
    )
    return dest


def _filter_escape(path: Path) -> str:
    return str(path).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
