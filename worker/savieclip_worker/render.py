"""Cuts a clip out of the source video, frames it, burns in captions and adds branding."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

from .captions import FONTS, STYLES, build_ass
from .framing import Analysis, Plan, camera_path, crop_fraction
from .media import run
from .sentences import Word

FONTS_DIR = Path(__file__).parent / "fonts"
ASPECTS = {"9:16": (9, 16), "1:1": (1, 1), "16:9": (16, 9)}

# A little room either side so the first and last syllables are never clipped.
PAD_BEFORE = 0.15
PAD_AFTER = 0.35


@dataclass
class Brand:
    font: str = "inter"  # a key of captions.FONTS
    text_color: str | None = None  # None: the caption style's own colours
    highlight_color: str | None = None
    caption_position: str = "lower"  # "lower" | "middle"
    logo_path: Path | None = None
    logo_position: str = "top-left"  # top-left | top-right | bottom-left | bottom-right
    logo_size: str = "medium"  # small | medium | large
    end_card: str = ""


@dataclass
class RenderSpec:
    start: float
    end: float
    aspect: str = "9:16"
    short_side: int = 1080  # 1080 for exports ("1080p"), 360 for previews
    caption_style: str = "bold"  # a key of captions.STYLES, or "none"
    watermark: bool = False
    crf: int = 20
    plan: Plan = field(default_factory=lambda: Plan("center"))
    brand: Brand = field(default_factory=Brand)
    # Scripture cards ({"ref", "text", "at"}), timed from the start of the rendered span (see clip_range).
    scripture: list[dict] = field(default_factory=list)


def clip_range(start: float, end: float, duration: float) -> tuple[float, float]:
    """The exact span rendered for a clip, padding included. Framing analysis uses the same span."""
    return max(0.0, start - PAD_BEFORE), min(duration, end + PAD_AFTER)


def output_size(aspect: str, short_side: int) -> tuple[int, int]:
    aw, ah = ASPECTS[aspect]
    if aw >= ah:
        w, h = round(short_side * aw / ah), short_side
    else:
        w, h = short_side, round(short_side * ah / aw)
    return w - w % 2, h - h % 2


def center_crop(src_w: int, src_h: int, aspect: str) -> tuple[int, int, int, int]:
    """Largest centred crop of the source with the target aspect ratio: (w, h, x, y)."""
    fw, fh = crop_fraction(src_w, src_h, aspect)
    w, h = int(src_w * fw), int(src_h * fh)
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


# ---------------------------------------------------------------------------
# Framing filters. Each returns a filter chain from [0:v] to [framed].


def _even(v: float) -> int:
    v = int(round(v))
    return v - v % 2


def _center_filter(src_w: int, src_h: int, aspect: str, out_w: int, out_h: int) -> str:
    cw, ch, cx, cy = center_crop(src_w, src_h, aspect)
    return f"[0:v]crop={cw}:{ch}:{cx}:{cy},scale={out_w}:{out_h}:flags=lanczos,setsar=1[framed]"


def _follow_filter(analysis: Analysis, plan: Plan, aspect: str, out_w: int, out_h: int, workdir: Path) -> str:
    """A crop window that moves with the subject, driven frame by frame through sendcmd."""
    src_w, src_h = analysis.src_w, analysis.src_h
    cw, ch, _, _ = center_crop(src_w, src_h, aspect)
    path = camera_path(analysis, plan.people, aspect)
    lines = []
    last = None
    first = None
    for t, x, y in path:
        px = min(max(_even(x * src_w - cw / 2), 0), src_w - cw)
        py = min(max(_even(y * src_h - ch / 2), 0), src_h - ch)
        first = first or (px, py)
        if (px, py) != last:
            lines.append(f"{t:.3f} crop@fr x {px}, crop@fr y {py};")
            last = (px, py)
    cmd_file = workdir / "camera.cmd"
    cmd_file.write_text("\n".join(lines) + "\n")
    x0, y0 = first or (0, 0)
    return (
        f"[0:v]sendcmd=f='{_filter_escape(cmd_file)}',crop@fr={cw}:{ch}:{x0}:{y0},"
        f"scale={out_w}:{out_h}:flags=lanczos,setsar=1[framed]"
    )


def _split_filter(analysis: Analysis, plan: Plan, out_w: int, out_h: int) -> str:
    """Two people, one above the other, each in a still crop around where they sit."""
    src_w, src_h = analysis.src_w, analysis.src_h
    half_h = out_h // 2
    half_h -= half_h % 2
    ratio = out_w / half_h
    crops = []
    for pid in plan.people[:2]:
        p = next(x for x in analysis.people if x.id == pid)
        ch = min(src_h, max(p.h * src_h * 3.8, src_h * 0.4))
        cw = ch * ratio
        if cw > src_w:
            cw, ch = src_w, src_w / ratio
        x = min(max(p.cx * src_w - cw / 2, 0), src_w - cw)
        y = min(max(p.cy * src_h + 0.15 * ch - ch / 2, 0), src_h - ch)
        crops.append(f"crop={_even(cw)}:{_even(ch)}:{_even(x)}:{_even(y)},scale={out_w}:{half_h}:flags=lanczos,setsar=1")
    return (
        f"[0:v]split=2[sa][sb];[sa]{crops[0]}[top];[sb]{crops[1]}[bot];"
        f"[top][bot]vstack=inputs=2,scale={out_w}:{out_h},setsar=1[framed]"
    )


def _fit_filter(out_w: int, out_h: int) -> str:
    """The whole frame, over a blurred, zoomed copy of itself filling the rest."""
    return (
        f"[0:v]split=2[bg][fg];"
        f"[bg]scale={out_w // 4}:{out_h // 4}:force_original_aspect_ratio=increase,crop={out_w // 4}:{out_h // 4},"
        f"gblur=sigma=12,scale={out_w}:{out_h},eq=brightness=-0.08[blur];"
        f"[fg]scale={out_w}:{out_h}:force_original_aspect_ratio=decrease:flags=lanczos[sharp];"
        f"[blur][sharp]overlay=(W-w)/2:(H-h)/2,setsar=1[framed]"
    )


LOGO_WIDTH = {"small": 0.12, "medium": 0.18, "large": 0.26}


def build_filter(
    spec: RenderSpec, analysis: Analysis | None, src_w: int, src_h: int, ass_path: Path, workdir: Path
) -> tuple[str, str]:
    """The full filter graph and the label of its video output."""
    out_w, out_h = output_size(spec.aspect, spec.short_side)
    plan = spec.plan
    if plan.mode == "follow" and analysis is not None and plan.people:
        frame = _follow_filter(analysis, plan, spec.aspect, out_w, out_h, workdir)
    elif plan.mode == "split" and analysis is not None and len(plan.people) == 2:
        frame = _split_filter(analysis, plan, out_w, out_h)
    elif plan.mode == "fit":
        frame = _fit_filter(out_w, out_h)
    else:
        frame = _center_filter(src_w, src_h, spec.aspect, out_w, out_h)

    graph = frame + f";[framed]subtitles=filename='{_filter_escape(ass_path)}':fontsdir='{_filter_escape(FONTS_DIR)}'[cap]"
    out = "cap"
    logo = spec.brand.logo_path
    if logo is not None and logo.exists():
        lw = _even(out_w * LOGO_WIDTH.get(spec.brand.logo_size, 0.18))
        margin = _even(min(out_w, out_h) * 0.045)
        pos = spec.brand.logo_position
        x = f"{margin}" if "left" in pos else f"W-w-{margin}"
        y = f"{margin}" if "top" in pos else f"H-h-{margin}"
        graph += f";[1:v]scale={lw}:-1,format=rgba[logo];[cap][logo]overlay={x}:{y}:format=auto[branded]"
        out = "branded"
    return graph, out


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
    analysis: Analysis | None = None,
) -> Path:
    start, end = clip_range(spec.start, spec.end, duration)
    length = end - start
    out_w, out_h = output_size(spec.aspect, spec.short_side)
    brand = spec.brand
    style = STYLES.get(spec.caption_style)
    logo_corner = brand.logo_position if brand.logo_path else None

    ass = build_ass(
        clip_words(words, start, end) if style else [],
        width=out_w,
        height=out_h,
        style=style or STYLES["bold"],
        font=FONTS.get(brand.font, FONTS["inter"]).family,
        clip_duration=length,
        position="middle" if spec.plan.mode == "split" else brand.caption_position,
        text_color=brand.text_color,
        highlight_color=brand.highlight_color,
        end_card=brand.end_card,
        watermark="Made with SavieClip" if spec.watermark else None,
        watermark_corner="top-left" if logo_corner == "top-right" else "top-right",
        scripture=spec.scripture,
        logo_on_top=bool(logo_corner and logo_corner.startswith("top")),
    )
    ass_path = workdir / f"{dest.stem}.ass"
    ass_path.write_text(ass, encoding="utf-8")
    graph, out = build_filter(spec, analysis, src_w, src_h, ass_path, workdir)

    cmd = ["ffmpeg", "-y", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", str(source)]
    if brand.logo_path is not None and brand.logo_path.exists():
        cmd += ["-i", str(brand.logo_path)]
    cmd += [
        "-filter_complex", graph, "-map", f"[{out}]", "-map", "0:a:0?",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", str(spec.crf), "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "160k" if spec.short_side >= 720 else "96k", "-ac", "2",
        "-movflags", "+faststart", "-shortest",
        str(dest),
    ]
    run(cmd)
    return dest


def _filter_escape(path: Path) -> str:
    return str(path).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
