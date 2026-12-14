"""Clip picking with Claude.

The transcript goes in as numbered sentences; Claude answers with sentence ranges and,
for each, the hook, the payoff and a plain reason. Those reasons are shown to the user
instead of a "virality score", so they can judge each pick for themselves.
"""

from __future__ import annotations

import json
import logging

import anthropic

from ..chapters import KINDS, Chapter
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


CHAPTERS_SCHEMA = {
    "type": "array",
    "items": {
        "type": "object",
        "properties": {
            "start_sentence": {"type": "integer"},
            "title": {"type": "string"},
            "kind": {"type": "string", "enum": sorted(KINDS)},
            "summary": {"type": "string"},
        },
        "required": ["start_sentence", "title", "kind", "summary"],
        "additionalProperties": False,
    },
}

# The first pass over a video also splits it into chapters, in the same request.
SCHEMA_WITH_CHAPTERS = {
    "type": "object",
    "properties": {"chapters": CHAPTERS_SCHEMA, "clips": SCHEMA["properties"]["clips"]},
    "required": ["chapters", "clips"],
    "additionalProperties": False,
}

CHAPTERS_ASK = """\
First, divide the whole video into chapters, the parts a viewer would see in a table of contents.
For a church service that means worship, prayer, scripture readings, the sermon (with a chapter for each
main point when they are clear), the altar call, testimonies, announcements and the offering. For a podcast:
the intro, each topic, ad reads and the outro. Chapters run in order and cover the whole transcript: give
each chapter's first sentence, and it ends where the next one starts. Most chapters last 3 to 12 minutes,
though a short prayer or reading can be its own chapter. Titles are at most 7 words, in the speaker's main
language; the summary is one sentence in English. Kinds: teaching for sermons, lessons and talks; story for
a long illustration or personal story; discussion for conversation; other when nothing fits.
Then pick the clips. Never pick clips from worship, announcements, offering or ad chapters."""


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
        self,
        sentences: list[Sentence],
        *,
        count: int,
        content_type: str,
        language: str,
        focus: str | None,
        chapters: bool = False,
        within: tuple[int, int] | None = None,
        within_title: str = "",
    ) -> tuple[list[Pick], list[Chapter]]:
        """Clip picks and, when `chapters` is set, the video's chapters (else an empty list)."""
        ask = f"Pick the {count} best clips, strongest first."
        if focus:
            ask = (
                f'The user is looking for moments about: "{focus}". '
                f"Pick up to {count} clips about that, strongest first. Return fewer if fewer fit; never pad."
            )
        if within:
            name = f' (the chapter "{within_title}")' if within_title else ""
            ask += f" Only pick clips from sentences {within[0]} to {within[1]}{name}. Return fewer if fewer are good; never pad."
        note = CONTENT_NOTES.get(content_type, "")
        parts = (note, f"Spoken language setting: {language}.", CHAPTERS_ASK if chapters else "", ask)
        user = "\n".join(x for x in parts if x)
        schema = SCHEMA_WITH_CHAPTERS if chapters else SCHEMA

        # The transcript sits in a cached system block. Topic searches on the same video send the
        # same system blocks and schema, so a second search soon after the first reuses the cache.
        with self.client.beta.messages.stream(
            model=settings.claude_model,
            max_tokens=32000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "medium", "format": {"type": "json_schema", "schema": schema}},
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
        found = [
            Chapter(int(c["start_sentence"]), int(c["start_sentence"]), c["title"], c["kind"], c["summary"])
            for c in data.get("chapters", [])
        ]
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
        ], found
