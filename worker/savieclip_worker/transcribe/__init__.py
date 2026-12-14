"""Speech-to-text providers. Each returns timed words with punctuation attached."""

from __future__ import annotations

from pathlib import Path
from typing import Callable, Protocol

from ..config import settings
from ..sentences import Word


class Transcriber(Protocol):
    name: str

    def transcribe(
        self, audio: Path, duration: float, language: str, vocabulary: list[str], progress: Callable[[str, float], None]
    ) -> list[Word]: ...


def get_transcriber() -> Transcriber:
    if settings.transcribe_provider == "openai":
        from .openai_compat import OpenAICompatTranscriber

        return OpenAICompatTranscriber()
    from .fake import FakeTranscriber

    return FakeTranscriber()
