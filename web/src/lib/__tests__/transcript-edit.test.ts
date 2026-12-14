import { describe, expect, it } from "vitest";
import type { Sentence, Word } from "@/db/schema";
import { EditError, editSentence, mergeVocabulary, newTerms } from "../transcript-edit";

function transcript(text: string[]): { words: Word[]; sentences: Sentence[] } {
  const words: Word[] = [];
  const sentences: Sentence[] = [];
  let t = 0;
  text.forEach((sentence, i) => {
    const w0 = words.length;
    for (const tok of sentence.split(" ")) {
      words.push({ w: tok, s: t, e: t + 0.4 });
      t += 0.5;
    }
    sentences.push({ i, s: words[w0].s, e: words[words.length - 1].e, w0, w1: words.length - 1, text: sentence });
  });
  return { words, sentences };
}

describe("editSentence", () => {
  const base = transcript(["Pastor Ade said grace.", "Then we sang.", "God is good."]);

  it("keeps timings when only spellings change", () => {
    const r = editSentence(base.words, base.sentences, 0, "Pastor Adé said grace.");
    expect(r.words[1]).toEqual({ w: "Adé", s: 0.5, e: 0.9 });
    expect(r.words[0]).toBe(base.words[0]);
    expect(r.sentences[0].text).toBe("Pastor Adé said grace.");
    expect(r.changed).toBe(true);
  });

  it("shares the sentence's time out when the word count changes, and shifts later sentences", () => {
    const r = editSentence(base.words, base.sentences, 1, "Then all of us sang together.");
    const s = r.sentences[1];
    const edited = r.words.slice(s.w0, s.w1 + 1);
    expect(edited.map((w) => w.w)).toEqual(["Then", "all", "of", "us", "sang", "together."]);
    expect(edited[0].s).toBe(base.sentences[1].s);
    expect(edited.at(-1)!.e).toBe(base.sentences[1].e);
    for (let k = 1; k < edited.length; k++) expect(edited[k].s).toBeCloseTo(edited[k - 1].e);
    // Sentence times are unchanged, later sentences point at the same words as before.
    expect(r.sentences.map((x) => [x.s, x.e])).toEqual(base.sentences.map((x) => [x.s, x.e]));
    const third = r.sentences[2];
    expect(r.words.slice(third.w0, third.w1 + 1).map((w) => w.w).join(" ")).toBe("God is good.");
  });

  it("refuses empty sentences", () => {
    expect(() => editSentence(base.words, base.sentences, 2, "   ")).toThrow(EditError);
  });

  it("can drop words", () => {
    const r = editSentence(base.words, base.sentences, 0, "Grace.");
    expect(r.words.length).toBe(base.words.length - 3);
    expect(r.sentences[1].w0).toBe(1);
  });
});

describe("word list", () => {
  it("finds new and respelled terms", () => {
    expect(newTerms("pastor ade from rccg said", "Pastor Adéyemi from RCCG said, abeg!")).toEqual(["Adéyemi", "abeg"]);
  });

  it("merges without duplicates", () => {
    expect(mergeVocabulary("Abeg\nRCCG", ["abeg", "Adéyemi"])).toBe("Abeg\nRCCG\nAdéyemi");
  });
});
