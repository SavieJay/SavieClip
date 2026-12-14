"""A placeholder transcript, so the whole app can be tried before a speech-to-text key is set.

The words do NOT match the audio. The app labels these projects as using a demo transcript.
"""

from __future__ import annotations

from pathlib import Path
from typing import Callable

from ..sentences import Word

SAMPLE = """\
Why do so many people give up right before their breakthrough? I want you to hold on to that question.
Here is the truth nobody tells you. Consistency beats talent when talent refuses to show up.
Let me tell you a story. When I started, I had nothing but a phone and a borrowed microphone.
Every Sunday I recorded the message, and every Monday I posted it. For eleven months, nobody watched.
And then one clip, just forty seconds long, reached two hundred thousand people in a single week.
So what changed? Nothing changed except that I did not stop.
Number one: start before you feel ready. Number two: show up when nobody is clapping.
Number three, and this is the one that matters most: stay faithful in the small things.
You see, the seed does not argue with the soil. It simply does what it was made to do.
Galatians 6:9 puts it plainly. Do not grow weary in doing good, for the harvest comes in its season.
If you remember one thing today, remember this. Your process is not a punishment; it is preparation.
Somebody here is tired. I know you are tired. But tired is not the same as finished.
What would happen if you gave it one more season? What would happen if you kept going?
That is why I keep saying it. Small steps, taken daily, become a staircase.
Now let me ask you something personal. Who are you doing this for?
Because when your why is clear, the how gets a lot easier.
Let's be honest for a moment. Most of us do not lack ideas; we lack follow-through.
Here is a simple practice. Every night, write down one thing you finished, no matter how small.
In thirty days you will have thirty proofs that you are someone who finishes.
And that, my friend, changes everything.
"""


class FakeTranscriber:
    name = "fake"

    def transcribe(
        self, audio: Path, duration: float, language: str, vocabulary: list[str], progress: Callable[[str, float], None]
    ) -> list[Word]:
        progress("Writing a demo transcript (no speech-to-text key set)", 0.5)
        tokens = SAMPLE.split()
        words: list[Word] = []
        t = 0.6
        i = 0
        per_word = 0.38  # about 2.6 words a second, a typical speaking pace
        while t < duration - 0.5:
            token = tokens[i % len(tokens)]
            length = per_word * (0.7 + min(len(token), 10) / 12)
            end = min(t + length, duration - 0.2)
            words.append(Word(w=token, s=round(t, 3), e=round(end, 3), c=1.0))
            t = end + (0.45 if token.endswith((".", "?", "!")) else 0.06)
            i += 1
        return words
