import type { Sentence, Word } from "@/db/schema";

export const MAX_SENTENCE_CHARS = 600;

export class EditError extends Error {}

/**
 * Replaces the words of one sentence with corrected text. Pure: returns new arrays.
 *
 * - Same number of words: every word keeps its exact timing, only the spelling changes.
 * - Different number: the sentence's time is shared out by word length, so the karaoke
 *   highlight still moves through it at a natural pace.
 *
 * Sentence boundaries and times never change, so clips (which start and end on sentences)
 * stay valid and keep their length.
 */
export function editSentence(words: Word[], sentences: Sentence[], index: number, text: string) {
  const sentence = sentences[index];
  if (!sentence) throw new EditError("That sentence doesn't exist.");
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) throw new EditError("A sentence can't be empty. Trim the clip instead to leave it out.");
  if (clean.length > MAX_SENTENCE_CHARS) throw new EditError("That sentence is too long.");
  const tokens = clean.split(" ");
  const old = words.slice(sentence.w0, sentence.w1 + 1);
  if (old.length === 0) throw new EditError("That sentence has no words to edit.");

  let replaced: Word[];
  if (tokens.length === old.length) {
    replaced = old.map((w, k) => (w.w === tokens[k] ? w : { w: tokens[k], s: w.s, e: w.e }));
  } else {
    const start = old[0].s;
    const end = old[old.length - 1].e;
    const weights = tokens.map((t) => t.length + 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let t = start;
    replaced = tokens.map((tok, k) => {
      const s = t;
      t = k === tokens.length - 1 ? end : t + ((end - start) * weights[k]) / total;
      return { w: tok, s: round(s), e: round(t) };
    });
  }

  const delta = replaced.length - old.length;
  const newWords = [...words.slice(0, sentence.w0), ...replaced, ...words.slice(sentence.w1 + 1)];
  const newSentences = sentences.map((s) => {
    if (s.i < index) return s;
    if (s.i === index) return { ...s, w1: s.w1 + delta, text: clean };
    return { ...s, w0: s.w0 + delta, w1: s.w1 + delta };
  });
  return { words: newWords, sentences: newSentences, changed: clean !== sentence.text };
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/** Words the user introduced or respelled, worth remembering for future transcriptions. */
export function newTerms(before: string, after: string): string[] {
  const strip = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const had = new Set(before.split(/\s+/).map(strip).map((w) => w.toLowerCase()));
  const out: string[] = [];
  for (const raw of after.split(/\s+/)) {
    const w = strip(raw);
    if (w.length < 2 || had.has(w.toLowerCase()) || out.includes(w)) continue;
    out.push(w);
  }
  return out;
}

/** Adds terms to a newline-separated word list without duplicates, within the list's size limit. */
export function mergeVocabulary(list: string, terms: string[], maxChars = 5000): string {
  const lines = list.split("\n").map((l) => l.trim()).filter(Boolean);
  const seen = new Set(lines.map((l) => l.toLowerCase()));
  for (const t of terms) {
    if (seen.has(t.toLowerCase())) continue;
    if ([...lines, t].join("\n").length > maxChars) break;
    lines.push(t);
    seen.add(t.toLowerCase());
  }
  return lines.join("\n");
}
