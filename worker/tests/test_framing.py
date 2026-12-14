"""Framing: who stays in shot. Unit tests on made-up detections, then real detection and
rendering on small synthetic videos with a known face in a known place."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from savieclip_worker.captions import STYLES, build_ass
from savieclip_worker.framing import (
    Analysis,
    Face,
    Person,
    Plan,
    analyse,
    build_people,
    camera_path,
    choose_auto,
    crop_fraction,
    plan_for,
    thumbnail,
)
from savieclip_worker.media import probe
from savieclip_worker.render import Brand, RenderSpec, output_size, render_clip

FACE = Path(__file__).parent / "fixtures" / "face.jpg"


def samples_of(*tracks, n=20, fps=4.0):
    """tracks: functions i -> (cx, cy, h) or None."""
    out = []
    for i in range(n):
        faces = []
        for tr in tracks:
            v = tr(i)
            if v is not None:
                faces.append(Face(cx=v[0], cy=v[1], w=v[2] * 0.6, h=v[2], score=0.9))
        out.append((i / fps, faces))
    return out


def analysis_of(people, w=1920, h=1080, n=20):
    return Analysis(start=0, end=n / 4, src_w=w, src_h=h, samples=n, people=people)


# --- people ------------------------------------------------------------------


def test_a_moving_speaker_stays_one_person():
    people = build_people(samples_of(lambda i: (0.2 + i * 0.03, 0.4, 0.2)))
    assert len(people) == 1
    assert people[0].presence == 1.0


def test_two_people_are_ordered_left_to_right_and_passers_by_are_dropped():
    people = build_people(
        samples_of(
            lambda i: (0.75, 0.4, 0.2),
            lambda i: (0.25, 0.45, 0.2),
            lambda i: (0.5, 0.2, 0.05) if i == 7 else None,  # one stray detection
        )
    )
    assert [round(p.cx, 2) for p in people] == [0.25, 0.75]
    assert [p.id for p in people] == [0, 1]


def test_someone_who_leaves_and_comes_back_is_still_one_person():
    people = build_people(samples_of(lambda i: (0.6, 0.4, 0.2) if i < 6 or i > 15 else None, n=24))
    assert len(people) == 1


# --- choosing ----------------------------------------------------------------


def person(id, cx, presence=1.0, h=0.2):
    return Person(id=id, cx=cx, cy=0.4, h=h, presence=presence, points=[(i / 4, cx, 0.4, h) for i in range(20)])


def test_auto_follows_a_lone_speaker():
    plan = choose_auto(analysis_of([person(0, 0.7)]), "9:16")
    assert plan.mode == "follow" and plan.people == [0]


def test_auto_splits_a_two_person_podcast_for_vertical_but_not_square():
    a = analysis_of([person(0, 0.2), person(1, 0.8)])
    assert choose_auto(a, "9:16").mode == "split"
    assert choose_auto(a, "1:1").mode == "follow"


def test_auto_keeps_two_people_together_when_they_fit():
    plan = choose_auto(analysis_of([person(0, 0.45, h=0.1), person(1, 0.55, h=0.1)]), "1:1")
    assert plan.mode == "follow" and plan.people == [0, 1]


def test_auto_shows_a_wide_group_whole():
    a = analysis_of([person(0, 0.15), person(1, 0.5), person(2, 0.85)])
    assert choose_auto(a, "9:16").mode == "fit"


def test_auto_centres_when_nobody_is_found_or_shape_matches():
    assert choose_auto(analysis_of([]), "9:16").mode == "center"
    assert choose_auto(analysis_of([person(0, 0.2)]), "16:9").mode == "center"


def test_user_choices_win():
    a = analysis_of([person(0, 0.2), person(1, 0.8, presence=0.3)])
    assert plan_for(a, "9:16", "person", 0.78).people == [1]
    assert plan_for(a, "9:16", "fit", None).mode == "fit"
    assert plan_for(a, "9:16", "center", None).mode == "center"
    assert plan_for(None, "9:16", "auto", None).mode == "center"
    # Split only exists for vertical clips; square falls back to automatic.
    assert plan_for(a, "1:1", "split", None).mode != "split"


# --- camera ------------------------------------------------------------------


def test_camera_ignores_small_movements_and_never_leaves_the_frame():
    jitter = [(i / 4, 0.5 + (0.01 if i % 2 else -0.01), 0.4, 0.2) for i in range(40)]
    a = Analysis(0, 10, 1920, 1080, 40, [Person(0, 0.5, 0.4, 0.2, 1.0, jitter)])
    xs = {round(x, 4) for _, x, _ in camera_path(a, [0], "9:16")}
    assert len(xs) <= 3  # still, apart from smoothing at the very start

    edge = [(i / 4, 0.99, 0.05, 0.2) for i in range(40)]
    a = Analysis(0, 10, 1920, 1080, 40, [Person(0, 0.99, 0.05, 0.2, 1.0, edge)])
    fw, fh = crop_fraction(1920, 1080, "9:16")
    for _, x, y in camera_path(a, [0], "9:16"):
        assert fw / 2 - 1e-9 <= x <= 1 - fw / 2 + 1e-9
        assert fh / 2 - 1e-9 <= y <= 1 - fh / 2 + 1e-9


def test_camera_follows_a_big_move():
    pts = [(i / 4, 0.2 if i < 20 else 0.8, 0.4, 0.2) for i in range(40)]
    a = Analysis(0, 10, 1920, 1080, 40, [Person(0, 0.5, 0.4, 0.2, 1.0, pts)])
    path = camera_path(a, [0], "9:16")
    assert path[0][1] < 0.3 and path[-1][1] > 0.7


# --- captions ----------------------------------------------------------------


def test_end_card_replaces_captions_at_the_end():
    words = [{"w": f"w{i}", "s": i * 0.5, "e": i * 0.5 + 0.4} for i in range(20)]
    ass = build_ass(words, width=1080, height=1920, style=STYLES["bold"], font="Inter ExtraBold",
                    clip_duration=10.0, end_card="Join us Sunday 9am")
    assert "Join us Sunday 9am" in ass and "\\fad(250,0)" in ass
    for line in ass.splitlines():
        if ",Caption," in line:
            end = line.split(",")[2]
            assert end <= "0:00:07.00"


def test_middle_position_and_brand_colours():
    words = [{"w": "hello", "s": 0, "e": 0.5}]
    ass = build_ass(words, width=1080, height=1920, style=STYLES["clean"], font="Anton", clip_duration=2,
                    position="middle", text_color="#112233", highlight_color="#445566")
    caption = next(l for l in ass.splitlines() if l.startswith("Style: Caption"))
    assert caption.split(",")[18] == "5" and "&H00332211" in caption
    assert "&H00665544" in ass


# --- real detection and rendering --------------------------------------------


def make_video(tmp: Path, name: str, overlays: list[str], seconds: float = 6) -> Path:
    """A 1280x720 video with the face pasted in by overlay expressions, plus a tone for audio."""
    out = tmp / name
    n = len(overlays)
    parts = [f"[1:v]scale=-1:230,split={n}" + "".join(f"[f{i}]" for i in range(n))]
    prev = "0:v"
    for i, ov in enumerate(overlays):
        parts.append(f"[{prev}][f{i}]overlay={ov}:eval=frame[v{i + 1}]")
        prev = f"v{i + 1}"
    graph = ";".join(parts)
    splits = n
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error",
         "-f", "lavfi", "-i", f"color=c=0x6a7f8f:s=1280x720:r=25:d={seconds}",
         "-loop", "1", "-i", str(FACE),
         "-f", "lavfi", "-i", f"sine=frequency=330:duration={seconds}",
         "-filter_complex", graph, "-map", f"[v{splits}]", "-map", "2:a",
         "-t", str(seconds), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", str(out)],
        check=True,
    )
    return out


def face_centres(video: Path) -> list[float]:
    """Horizontal face centre (fraction of width) in a few frames of a rendered clip."""
    info = probe(video)
    a = analyse(video, 0, info.duration, info.width, info.height)
    return [pt[1] for p in a.people for pt in p.points]


@pytest.fixture(scope="module")
def tmp(tmp_path_factory):
    return tmp_path_factory.mktemp("framing")


def test_follow_keeps_a_walking_speaker_in_a_vertical_crop(tmp):
    # Walks from the left edge to the right edge over six seconds.
    src = make_video(tmp, "walk.mp4", ["x='40+(W-w-80)*t/6':y=140"])
    info = probe(src)
    a = analyse(src, 0, info.duration, info.width, info.height)
    assert len(a.people) == 1
    assert a.people[0].points[0][1] < 0.25 and a.people[0].points[-1][1] > 0.75

    plan = plan_for(a, "9:16", "auto", None)
    assert plan.mode == "follow"
    out = render_clip(src, tmp / "walk-916.mp4", words=[], spec=RenderSpec(0, info.duration, "9:16", 360, plan=plan),
                      src_w=info.width, src_h=info.height, duration=info.duration, workdir=tmp, analysis=a)
    o = probe(out)
    assert (o.width, o.height) == output_size("9:16", 360)
    xs = face_centres(out)
    assert len(xs) >= 10, "the face should be visible in the vertical clip almost all the time"
    assert all(0.15 < x < 0.85 for x in xs)

    # A plain centre crop of the same video loses her for most of the walk.
    centre = render_clip(src, tmp / "walk-centre.mp4", words=[], spec=RenderSpec(0, info.duration, "9:16", 360),
                         src_w=info.width, src_h=info.height, duration=info.duration, workdir=tmp)
    assert len(face_centres(centre)) < len(xs)


def test_two_people_split_screen_and_thumbnails(tmp):
    src = make_video(tmp, "pod.mp4", ["x=60:y=200", "x=W-w-60:y=200"])
    info = probe(src)
    a = analyse(src, 0, info.duration, info.width, info.height)
    assert len(a.people) == 2

    plan = plan_for(a, "9:16", "auto", None)
    assert plan.mode == "split"
    brand = Brand(caption_position="lower", end_card="Subscribe")
    words = [{"w": "hello", "s": 0.2, "e": 0.8}, {"w": "there.", "s": 0.9, "e": 1.4}]
    out = render_clip(src, tmp / "pod-split.mp4", words=words,
                      spec=RenderSpec(0, info.duration, "9:16", 360, plan=plan, brand=brand),
                      src_w=info.width, src_h=info.height, duration=info.duration, workdir=tmp, analysis=a)
    o = probe(out)
    assert (o.width, o.height) == (360, 640)
    ys = [pt[2] for p in analyse(out, 0, o.duration, o.width, o.height).people for pt in p.points]
    assert any(y < 0.5 for y in ys) and any(y > 0.5 for y in ys), "one face in each half"

    thumb = thumbnail(src, a, a.people[1], tmp / "p1.jpg")
    import cv2

    img = cv2.imread(str(thumb))
    assert img.shape[:2] == (160, 160)


def test_fit_and_logo(tmp):
    src = make_video(tmp, "group.mp4", ["x=40:y=200", "x=(W-w)/2:y=200", "x=W-w-40:y=200"], seconds=3)
    info = probe(src)
    logo = tmp / "logo.png"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=200x80", "-frames:v", "1", str(logo)],
                   check=True)
    out = render_clip(src, tmp / "group-fit.mp4", words=[],
                      spec=RenderSpec(0, info.duration, "9:16", 360, plan=Plan("fit"),
                                      brand=Brand(logo_path=logo, logo_position="top-left")),
                      src_w=info.width, src_h=info.height, duration=info.duration, workdir=tmp)
    frame = tmp / "fit.png"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1", "-i", str(out), "-frames:v", "1", str(frame)], check=True)
    import cv2

    img = cv2.imread(str(frame))
    b, g, r = (int(v) for v in img[25, 25])
    assert r > 180 and g < 80 and b < 80, "the logo sits in the top-left corner"
    assert len(face_centres(out)) > 0
