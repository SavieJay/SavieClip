"""Thin wrappers around ffprobe and ffmpeg."""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

from .errors import UserFacingError


@dataclass
class MediaInfo:
    duration: float
    width: int
    height: int
    has_audio: bool


def run(cmd: list[str], timeout: float | None = None) -> None:
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if proc.returncode != 0:
        tail = "\n".join(proc.stderr.strip().splitlines()[-15:])
        raise RuntimeError(f"{cmd[0]} failed ({proc.returncode}):\n{tail}")


def probe(path: Path) -> MediaInfo:
    proc = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise UserFacingError("We couldn't read this file. Please upload a video file such as MP4 or MOV.")
    data = json.loads(proc.stdout)
    streams = data.get("streams", [])
    video = next((s for s in streams if s.get("codec_type") == "video" and s.get("disposition", {}).get("attached_pic") != 1), None)
    audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if video is None:
        raise UserFacingError("This file has no video track. Audio-only uploads aren't supported yet.")
    if audio is None:
        raise UserFacingError("This video has no sound, so there is nothing to transcribe.")
    duration = float(data.get("format", {}).get("duration") or video.get("duration") or 0)
    width, height = int(video["width"]), int(video["height"])
    rotation = _rotation(video)
    if rotation in (90, 270):
        width, height = height, width
    return MediaInfo(duration=duration, width=width, height=height, has_audio=True)


def _rotation(stream: dict) -> int:
    for side in stream.get("side_data_list", []) or []:
        if "rotation" in side:
            return abs(int(side["rotation"])) % 360
    tag = (stream.get("tags") or {}).get("rotate")
    return abs(int(tag)) % 360 if tag else 0


def extract_audio(src: Path, dest: Path, start: float | None = None, duration: float | None = None) -> Path:
    """Mono 16 kHz MP3 at 32 kbps: small enough to send to a speech API (about 14 MB per hour)."""
    cmd = ["ffmpeg", "-y", "-v", "error"]
    if start is not None:
        cmd += ["-ss", f"{start:.3f}"]
    cmd += ["-i", str(src)]
    if duration is not None:
        cmd += ["-t", f"{duration:.3f}"]
    cmd += ["-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", str(dest)]
    run(cmd)
    return dest
