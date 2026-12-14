// Run with: node --test extension/classify.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, importPage } from "./classify.js";

test("Drive and Dropbox files can be imported", () => {
  assert.equal(classify("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing").kind, "import");
  assert.equal(classify("https://www.dropbox.com/scl/fi/abc123/sermon.mp4?rlkey=x&dl=0").kind, "import");
  assert.equal(classify("https://cdn.example.org/media/service.mp4").kind, "import");
});

test("a Drive folder or a plain page is not a video", () => {
  const folder = classify("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp");
  assert.equal(folder.kind, "other");
  assert.match(folder.hint, /not a folder/);
  assert.equal(classify("https://example.org/").kind, "other");
  assert.equal(classify("http://cdn.example.org/service.mp4").kind, "other");
  assert.equal(classify("chrome://extensions").kind, "other");
});

test("YouTube links go to the Studio download page", () => {
  for (const url of [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://m.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ",
  ]) {
    const r = classify(url);
    assert.equal(r.kind, "youtube", url);
    assert.equal(r.studio, "https://studio.youtube.com/video/dQw4w9WgXcQ/edit", url);
  }
  assert.equal(classify("https://www.youtube.com/@gracechapel").studio, "https://studio.youtube.com/");
});

test("import page link", () => {
  assert.equal(
    importPage("https://savieclip.netlify.app/", "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view"),
    "https://savieclip.netlify.app/dashboard?import=https%3A%2F%2Fdrive.google.com%2Ffile%2Fd%2F1AbCdEfGhIjKlMnOp%2Fview",
  );
});
