"""Clip picking with Claude.

The transcript goes in as numbered sentences; Claude answers with sentence ranges and,
for each, the hook, the payoff and a plain reason. Those reasons are shown to the user
instead of a "virality score", so they can judge each pick for themselves.
"""

from __future__ import annotations

import json
import logging

import anthropic

from ..config import settings
from ..sentences import Sentence
from . import MAX_SECONDS, MIN_SECONDS, Pick

log = logging.getLogger(__name__)

INSTRUCTIONS = f"""\
You pick short social clips (TikTok, Reels, Shorts) out of a long video's transcript.

The transcript is a list of numbered sentences: [index] mm:ss text.
Each clip is a range of whole sentences, from start_sentence to end_sentence inclusive.

What makes a good clip:
- It stands on its own. Someone scrolling past, who never saw the full video, understands it.
- The first sentence grabs attention: a question, a bold claim, the start of a story, a striking line.
- It ends on a payoff: the answer, the punchline, the lesson, the turn in the story. Never end mid-thought.
- It is between {int(MIN_SECONDS)} and {int(MAX_SECONDS)} seconds long; 30 to 60 seconds is usually best.
- Clips do not overlap, and each one covers a different idea.

Avoid: greetings, announcements, housekeeping, sponsor reads, long silences, and music or singing
with no speech (in a church service, skip worship songs, offering and announcements unless asked).

Be honest about context. If a clip could mislead or change the speaker's meaning without what came
before it (for example a quote they go on to disagree with, or scripture cut away from its point),
say so in context_warning. Otherwise leave context_warning as an empty string.

Writing:
- title: a short, specific title, at most 9 words, in the language the speaker mostly uses.
- hook: one sentence, in English, describing what grabs attention at the start.
- payoff: one sentence, in English, describing what the viewer gets by the end.
- reason: one or two sentences, in English, on why this moment works as a clip.
The speaker may mix English with Nigerian Pidgin, Yoruba, Igbo or Hausa; that is normal.
"""

CONTENT_NOTES = {
    "sermon": "This is a sermon or church service. Favour the clearest teaching points, illustrations and quotable lines.",
    "podcast": "This is a podcast or interview. Favour stories, strong opinions and moments of disagreement or surprise.",
    "talk": "This is a talk, lecture or class. Favour clear explanations, memorable examples and practical advice.",
}

SCHEMA = {
    "type": "object",
    "properties": {
        "clips": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "start_sentence": {"type": "integer"},
                    "end_sentence": {"type": "integer"},
                    "title": {"type": "string"},
                    "hook": {"type": "string"},
                    "payoff": {"type": "string"},
                    "reason": {"type": "string"},
                    "context_warning": {"type": "string"},
                },
                "required": ["start_sentence", "end_sentence", "title", "hook", "payoff", "reason", "context_warning"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["clips"],
    "additionalProperties": False,
}


def format_transcript(sentences: list[Sentence]) -> str:
    lines = []
    for s in sentences:
        m, sec = divmod(int(s["s"]), 60)
        lines.append(f"[{s['i']}] {m:02d}:{sec:02d} {s['text']}")
    return "\n".join(lines)


class ClaudePicker:
    def __init__(self) -> None:
        # With no ANTHROPIC_API_KEY the SDK falls back to other configured credentials.
        self.client = anthropic.Anthropic(max_retries=4)

    def pick(
        self, sentences: list[Sentence], *, count: int, content_type: str, language: str, focus: str | None
    ) -> list[Pick]:
        ask = f"Pick the {count} best clips, strongest first."
        if focus:
            ask = (
                f'The user is looking for moments about: "{focus}". '
                f"Pick up to {count} clips about that, strongest first. Return fewer if fewer fit; never pad."
            )
        note = CONTENT_NOTES.get(content_type, "")
        user = "\n".join(x for x in (note, f"Spoken language setting: {language}.", ask) if x)

        # The transcript sits in a cached system block, so later topic searches
        # on the same video reuse it instead of paying for it again.
        with self.client.beta.messages.stream(
            model=settings.claude_model,
            max_tokens=32000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
            system=[
                {"type": "text", "text": INSTRUCTIONS},
                {"type": "text", "text": "Transcript:\n" + format_transcript(sentences), "cache_control": {"type": "ephemeral"}},
            ],
            messages=[{"role": "user", "content": user}],
        ) as stream:
            message = stream.get_final_message()

        if message.stop_reason == "refusal":
            raise RuntimeError("Claude declined to pick clips for this transcript")
        if message.stop_reason == "max_tokens":
            raise RuntimeError("Claude's answer was cut off")
        text = next(b.text for b in message.content if b.type == "text")
        data = json.loads(text)
        log.info(
            "Claude picked %d clips (input %s, cache read %s, output %s tokens)",
            len(data["clips"]),
            message.usage.input_tokens,
            getattr(message.usage, "cache_read_input_tokens", None),
            message.usage.output_tokens,
        )
        return [
            Pick(
                start=int(c["start_sentence"]),
                end=int(c["end_sentence"]),
                title=c["title"].strip()[:120],
                hook=c["hook"].strip(),
                payoff=c["payoff"].strip(),
                reason=c["reason"].strip(),
                context_warning=c["context_warning"].strip(),
                picker="claude",
            )
            for c in data["clips"]
        ]
