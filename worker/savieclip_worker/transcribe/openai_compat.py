"""Speech-to-text through any OpenAI-compatible /audio/transcriptions endpoint
(OpenAI Whisper, Groq Whisper, and others), with word-level timestamps.

Long audio is sent in 10-minute pieces so each request stays well under upload limits.
"""

from __future__ import annotations

import re
import tempfile
import time
from pathlib import Path
from typing import Callable

import httpx

from ..config import settings
from ..media import extract_audio
from ..sentences import Word

CHUNK_SECONDS = 600

# Languages Whisper accepts as a hint. For anything else (Igbo, Nigerian Pidgin) we let it
# detect the language and rely on the vocabulary prompt instead.
WHISPER_LANGUAGES = {"en", "yo", "ha", "fr", "es", "pt", "ar", "sw", "de", "it", "nl", "hi", "zh", "ja", "ko", "ru"}

PIDGIN_HINT = "Wetin dey happen? Abeg, make una listen. E don do. Na so e be. Oya, make we go."


def _norm(token: str) -> str:
    return re.sub(r"[^\w']", "", token.lower())


def punctuate(words: list[Word], text: str) -> list[Word]:
    """Whisper's word list has no punctuation, but its segment text does.
    Copies each segment token's punctuation and casing onto the matching word."""
    tokens = text.split()
    out: list[Word] = []
    j = 0
    for word in words:
        target = _norm(word["w"])
        match = None
        for k in range(j, min(j + 4, len(tokens))):
            if _norm(tokens[k]) == target:
                match = k
                break
        if match is not None:
            out.append(Word(w=tokens[match], s=word["s"], e=word["e"]))
            j = match + 1
        else:
            out.append(Word(w=word["w"], s=word["s"], e=word["e"]))
    return out


def _prompt(language: str, vocabulary: list[str]) -> str:
    parts = []
    if language == "pcm":
        parts.append(PIDGIN_HINT)
    if vocabulary:
        parts.append("Names and terms: " + ", ".join(vocabulary) + ".")
    # Whisper reads only the last ~224 tokens of the prompt.
    return " ".join(parts)[-800:]


class OpenAICompatTranscriber:
    name = "openai"

    def __init__(self) -> None:
        if not settings.transcribe_api_key:
            raise RuntimeError("TRANSCRIBE_API_KEY is not set")
        self.client = httpx.Client(
            base_url=settings.transcribe_base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {settings.transcribe_api_key}"},
            timeout=httpx.Timeout(300.0, connect=20.0),
        )

    def transcribe(
        self, audio: Path, duration: float, language: str, vocabulary: list[str], progress: Callable[[str, float], None]
    ) -> list[Word]:
        words: list[Word] = []
        chunks = max(1, int((duration + CHUNK_SECONDS - 1) // CHUNK_SECONDS))
        with tempfile.TemporaryDirectory() as tmp:
            for n in range(chunks):
                start = n * CHUNK_SECONDS
                progress(f"Transcribing part {n + 1} of {chunks}", n / chunks)
                piece = extract_audio(audio, Path(tmp) / f"part{n}.mp3", start=start, duration=CHUNK_SECONDS)
                for w in self._request(piece, language, vocabulary):
                    words.append(Word(w=w["w"], s=round(w["s"] + start, 3), e=round(w["e"] + start, 3)))
        return words

    def _request(self, path: Path, language: str, vocabulary: list[str]) -> list[Word]:
        # A dict (a list for repeated fields): httpx 0.28+ rejects a list of pairs for multipart forms.
        data: dict[str, str | list[str]] = {
            "model": settings.transcribe_model,
            "response_format": "verbose_json",
            "timestamp_granularities[]": ["word", "segment"],
        }
        if language in WHISPER_LANGUAGES:
            data["language"] = language
        prompt = _prompt(language, vocabulary)
        if prompt:
            data["prompt"] = prompt

        for attempt in range(5):
            with path.open("rb") as fh:
                res = self.client.post("/audio/transcriptions", data=data, files={"file": (path.name, fh, "audio/mpeg")})
            if res.status_code == 429 or res.status_code >= 500:
                time.sleep(min(60, 2 ** attempt * 3))
                continue
            res.raise_for_status()
            body = res.json()
            raw = [Word(w=w["word"].strip(), s=float(w["start"]), e=float(w["end"])) for w in body.get("words", []) if w["word"].strip()]
            text = " ".join(seg.get("text", "").strip() for seg in body.get("segments", [])) or body.get("text", "")
            return punctuate(raw, text)
        res.raise_for_status()
        return []
