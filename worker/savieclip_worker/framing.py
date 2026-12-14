"""Who to keep in frame when a wide video becomes a vertical or square clip.

1. `analyse` samples the clip a few times a second and finds faces (YuNet, on CPU).
2. Faces are joined into people: the same face in nearby positions over time.
3. `choose_auto` picks a framing: follow one speaker, follow a group that fits, split the
   screen for two people far apart (a podcast), show the whole frame over a blurred copy
   (a group that won't fit), or a plain centre crop (no faces).
4. `camera_path` turns a person's positions into a calm camera move: small movements are
   ignored, jitter is smoothed out, and the crop never leaves the frame.

All positions are fractions of the source frame (0..1), so they don't depend on resolution.
"""

from __future__ import annotations

import logging
import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from statistics import median

import numpy as np

log = logging.getLogger(__name__)

MODEL = Path(__file__).parent / "models" / "face_detection_yunet_2023mar.onnx"
SAMPLE_FPS = 4.0
ANALYSIS_WIDTH = 640
MIN_SCORE = 0.6
PRESENT = 0.25  # in at least a quarter of the clip to count as someone the clip is about

FRAMING_MODES = ("auto", "center", "fit", "split", "person")


@dataclass
class Face:
    cx: float
    cy: float
    w: float
    h: float
    score: float


@dataclass
class Person:
    id: int
    cx: float
    cy: float
    h: float
    presence: float
    points: list[tuple[float, float, float, float]]  # (t, cx, cy, h)
    best_t: float = 0.0
    thumb_key: str | None = None

    def to_json(self) -> dict:
        return {
            "id": self.id,
            "cx": round(self.cx, 4),
            "cy": round(self.cy, 4),
            "h": round(self.h, 4),
            "presence": round(self.presence, 3),
            "bestT": round(self.best_t, 2),
            "thumbKey": self.thumb_key,
            "points": [[round(v, 4) for v in p] for p in self.points],
        }

    @staticmethod
    def from_json(d: dict) -> "Person":
        return Person(
            id=d["id"], cx=d["cx"], cy=d["cy"], h=d["h"], presence=d["presence"],
            points=[tuple(p) for p in d["points"]], best_t=d.get("bestT", 0.0), thumb_key=d.get("thumbKey"),
        )


@dataclass
class Analysis:
    start: float
    end: float
    src_w: int
    src_h: int
    samples: int
    people: list[Person] = field(default_factory=list)

    def to_json(self) -> dict:
        return {
            "version": 1,
            "range": [round(self.start, 3), round(self.end, 3)],
            "size": [self.src_w, self.src_h],
            "samples": self.samples,
            "people": [p.to_json() for p in self.people],
        }

    @staticmethod
    def from_json(d: dict) -> "Analysis":
        return Analysis(
            start=d["range"][0], end=d["range"][1], src_w=d["size"][0], src_h=d["size"][1],
            samples=d["samples"], people=[Person.from_json(p) for p in d["people"]],
        )


# ---------------------------------------------------------------------------
# Detection


def _frames(source: Path, start: float, end: float, width: int, height: int):
    """Yields (t, BGR frame) at SAMPLE_FPS, decoded and scaled by ffmpeg."""
    proc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-i", str(source), "-t", f"{end - start:.3f}",
         "-vf", f"fps={SAMPLE_FPS},scale={width}:{height}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
        stdout=subprocess.PIPE,
    )
    size = width * height * 3
    i = 0
    try:
        while True:
            buf = proc.stdout.read(size)
            if len(buf) < size:
                break
            yield i / SAMPLE_FPS, np.frombuffer(buf, np.uint8).reshape(height, width, 3)
            i += 1
    finally:
        proc.stdout.close()
        proc.wait()


def _quiet(cv2) -> None:
    """Only errors from OpenCV, not its notes about inference backends."""
    try:
        cv2.utils.logging.setLogLevel(cv2.utils.logging.LOG_LEVEL_ERROR)
    except AttributeError:
        pass


def detect(source: Path, start: float, end: float, src_w: int, src_h: int) -> list[tuple[float, list[Face]]]:
    import cv2

    _quiet(cv2)
    width = min(ANALYSIS_WIDTH, src_w)
    height = int(round(width * src_h / src_w / 2) * 2)
    detector = cv2.FaceDetectorYN.create(str(MODEL), "", (width, height), MIN_SCORE)
    out = []
    for t, frame in _frames(source, start, end, width, height):
        _, found = detector.detect(frame)
        faces = []
        for row in found if found is not None else []:
            x, y, w, h = (float(v) for v in row[:4])
            faces.append(Face(cx=(x + w / 2) / width, cy=(y + h / 2) / height, w=w / width, h=h / height, score=float(row[-1])))
        out.append((t, faces))
    return out


# ---------------------------------------------------------------------------
# People


def build_people(samples: list[tuple[float, list[Face]]]) -> list[Person]:
    """Joins faces across samples into people. Someone who walks across the stage stays one person."""
    n = max(1, len(samples))
    tracks: list[list[tuple[float, Face]]] = []
    for t, faces in samples:
        open_tracks = [tr for tr in tracks if t - tr[-1][0] <= 3.0]
        taken: set[int] = set()
        for face in sorted(faces, key=lambda f: -f.score):
            best, best_d = None, None
            for k, tr in enumerate(open_tracks):
                if k in taken:
                    continue
                last = tr[-1][1]
                d = abs(face.cx - last.cx) + 0.5 * abs(face.cy - last.cy)
                if d <= 0.12 + 0.8 * max(face.h, last.h) and (best_d is None or d < best_d):
                    best, best_d = k, d
            if best is None:
                tracks.append([(t, face)])
            else:
                taken.add(best)
                open_tracks[best].append((t, face))

    # Someone who leaves and comes back (or a cut back to them) starts a new track: join tracks
    # that never overlap in time and sit in about the same place.
    tracks.sort(key=lambda tr: tr[0][0])
    merged: list[list[tuple[float, Face]]] = []
    for tr in tracks:
        cx = median(f.cx for _, f in tr)
        for m in merged:
            if m[-1][0] < tr[0][0] and abs(median(f.cx for _, f in m) - cx) < 0.08:
                m.extend(tr)
                break
        else:
            merged.append(list(tr))

    people: list[Person] = []
    for tr in merged:
        if len(tr) < max(3, 0.1 * n):
            continue  # a passer-by, a face on a poster, a false detection
        best_t, best_face = max(tr, key=lambda p: p[1].score * p[1].h)
        people.append(
            Person(
                id=0,
                cx=median(f.cx for _, f in tr),
                cy=median(f.cy for _, f in tr),
                h=median(f.h for _, f in tr),
                presence=min(1.0, len(tr) / n),
                points=[(t, f.cx, f.cy, f.h) for t, f in tr],
                best_t=best_t,
            )
        )
    people.sort(key=lambda p: p.cx)
    for i, p in enumerate(people):
        p.id = i
    return people


# ---------------------------------------------------------------------------
# Choosing a framing


ASPECTS = {"9:16": 9 / 16, "1:1": 1.0, "16:9": 16 / 9}


def crop_fraction(src_w: int, src_h: int, aspect: str) -> tuple[float, float]:
    """Size of the largest crop with this aspect ratio, as fractions of the source width and height."""
    target = ASPECTS[aspect]
    if src_w / src_h > target:
        return (src_h * target) / src_w, 1.0
    return 1.0, (src_w / target) / src_h


@dataclass
class Plan:
    mode: str  # "center" | "follow" | "split" | "fit"
    people: list[int] = field(default_factory=list)  # who to follow, or [top, bottom] for split
    reason: str = ""


def choose_auto(analysis: Analysis, aspect: str) -> Plan:
    people = analysis.people
    fw, fh = crop_fraction(analysis.src_w, analysis.src_h, aspect)
    if fw > 0.98 and fh > 0.98:
        return Plan("center", reason="The video already has this shape.")
    if not people:
        return Plan("center", reason="No faces found, so the clip is centred.")
    main = [p for p in people if p.presence >= PRESENT] or [max(people, key=lambda p: p.presence)]
    if len(main) == 1:
        return Plan("follow", [main[0].id], "Follows the speaker.")
    spread = max(p.cx for p in main) - min(p.cx for p in main)
    if spread + max(p.h for p in main) <= fw * 0.85:
        return Plan("follow", [p.id for p in main], "Keeps everyone in frame.")
    if len(main) == 2 and aspect == "9:16":
        return Plan("split", [main[0].id, main[1].id], "Two people far apart: one above the other.")
    if len(main) >= 3:
        return Plan("fit", reason="A group too wide to crop: shows the whole frame.")
    return Plan("follow", [max(main, key=lambda p: p.presence).id], "Follows the person on screen most.")


def plan_for(analysis: Analysis | None, aspect: str, mode: str, person_cx: float | None) -> Plan:
    """Turns the user's choice for a clip into a concrete plan for one output shape."""
    if analysis is None or mode == "center":
        return Plan("center")
    if mode == "fit":
        return Plan("fit")
    if mode == "person" and person_cx is not None and analysis.people:
        nearest = min(analysis.people, key=lambda p: abs(p.cx - person_cx))
        return Plan("follow", [nearest.id], "Follows the person you chose.")
    if mode == "split" and aspect == "9:16" and len(analysis.people) >= 2:
        two = sorted(sorted(analysis.people, key=lambda p: -p.presence)[:2], key=lambda p: p.cx)
        return Plan("split", [two[0].id, two[1].id])
    return choose_auto(analysis, aspect)


# ---------------------------------------------------------------------------
# Camera movement


def _gaussian(values: list[float], sigma: float) -> list[float]:
    if sigma <= 0 or len(values) < 3:
        return values
    radius = int(3 * sigma)
    k = np.exp(-0.5 * (np.arange(-radius, radius + 1) / sigma) ** 2)
    k /= k.sum()
    padded = np.pad(np.asarray(values, float), radius, mode="edge")
    return list(np.convolve(padded, k, mode="valid"))


def camera_path(
    analysis: Analysis, people: list[int], aspect: str, fps: float = 25.0
) -> list[tuple[float, float, float]]:
    """Crop centre (t, cx, cy) for every output frame, as fractions of the source frame."""
    fw, fh = crop_fraction(analysis.src_w, analysis.src_h, aspect)
    duration = analysis.end - analysis.start
    n = max(1, analysis.samples)
    times = [i / SAMPLE_FPS for i in range(n)]
    chosen = [p for p in analysis.people if p.id in people]

    # Where the subject is at each sample: the middle of everyone chosen who is visible.
    target_x: list[float | None] = []
    target_y: list[float | None] = []
    for t in times:
        here = [pt for p in chosen for pt in p.points if abs(pt[0] - t) < 1e-6]
        if here:
            target_x.append(sum(pt[1] for pt in here) / len(here))
            # Put eyes about a third of the way down the crop.
            target_y.append(sum(pt[2] for pt in here) / len(here) + 0.15 * fh)
        else:
            target_x.append(None)
            target_y.append(None)
    xs = _fill(target_x, chosen[0].cx if chosen else 0.5)
    ys = _fill(target_y, (chosen[0].cy + 0.15 * fh) if chosen else 0.5)

    xs = _median_filter(xs, 5)
    ys = _median_filter(ys, 5)
    xs = _lazy(xs, dead_zone=0.12 * fw)
    ys = _lazy(ys, dead_zone=0.12 * fh)
    xs = _gaussian(xs, sigma=0.6 * SAMPLE_FPS)
    ys = _gaussian(ys, sigma=0.6 * SAMPLE_FPS)

    path = []
    frames = max(1, int(round(duration * fps)))
    for f in range(frames + 1):
        t = f / fps
        x = float(np.interp(t, times, xs))
        y = float(np.interp(t, times, ys))
        x = min(max(x, fw / 2), 1 - fw / 2)
        y = min(max(y, fh / 2), 1 - fh / 2)
        path.append((t, x, y))
    return path


def _fill(values: list[float | None], default: float) -> list[float]:
    """Holds the last known position through gaps; starts from the first known one."""
    first = next((v for v in values if v is not None), default)
    out, last = [], first
    for v in values:
        last = v if v is not None else last
        out.append(last)
    return out


def _median_filter(values: list[float], window: int) -> list[float]:
    half = window // 2
    return [float(np.median(values[max(0, i - half) : i + half + 1])) for i in range(len(values))]


def _lazy(values: list[float], dead_zone: float) -> list[float]:
    """A camera operator who only moves when the subject nears the edge of the shot."""
    if not values:
        return values
    cam = values[0]
    out = []
    for v in values:
        if v - cam > dead_zone:
            cam = v - dead_zone
        elif cam - v > dead_zone:
            cam = v + dead_zone
        out.append(cam)
    return out


# ---------------------------------------------------------------------------
# Entry points


def analyse(source: Path, start: float, end: float, src_w: int, src_h: int) -> Analysis:
    samples = detect(source, start, end, src_w, src_h)
    return Analysis(start=start, end=end, src_w=src_w, src_h=src_h, samples=len(samples), people=build_people(samples))


def thumbnail(source: Path, analysis: Analysis, person: Person, dest: Path, size: int = 160) -> Path:
    """A square head-and-shoulders picture of someone, for choosing who stays in frame."""
    import cv2

    t = analysis.start + person.best_t
    frame_path = dest.with_suffix(".frame.png")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.3f}", "-i", str(source), "-frames:v", "1", str(frame_path)],
        check=True,
    )
    img = cv2.imread(str(frame_path))
    frame_path.unlink(missing_ok=True)
    if img is None:
        raise RuntimeError("could not read a frame for the thumbnail")
    h, w = img.shape[:2]
    pt = min(person.points, key=lambda p: abs(p[0] - person.best_t))
    side = int(min(w, h, max(pt[3] * h * 2.2, 32)))
    x = int(min(max(pt[1] * w - side / 2, 0), w - side))
    y = int(min(max(pt[2] * h - side / 2, 0), h - side))
    crop = cv2.resize(img[y : y + side, x : x + side], (size, size), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(dest), crop, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return dest
