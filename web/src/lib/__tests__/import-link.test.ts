import { describe, expect, it } from "vitest";
import { YOUTUBE_HELP, checkImportLink, titleFromLink } from "../import-link";
import { safeNext, withNext } from "../next-path";

describe("checkImportLink", () => {
  it("accepts Drive, Dropbox and direct video links", () => {
    expect(checkImportLink("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")).toMatchObject({ ok: true, source: "Google Drive" });
    expect(checkImportLink("https://www.dropbox.com/scl/fi/abc/Sunday_Service.mp4?rlkey=x&dl=0")).toMatchObject({
      ok: true,
      source: "Dropbox",
      filename: "Sunday_Service.mp4",
    });
    expect(checkImportLink(" https://cdn.example.org/media/service.mov ")).toMatchObject({ ok: true, filename: "service.mov" });
  });

  it("explains YouTube instead of importing it", () => {
    for (const url of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ", "https://m.youtube.com/shorts/x"]) {
      expect(checkImportLink(url)).toEqual({ ok: false, error: YOUTUBE_HELP });
    }
    expect(YOUTUBE_HELP).toMatch(/YouTube Studio/);
  });

  it("refuses what it can't fetch", () => {
    expect(checkImportLink("not a link").ok).toBe(false);
    expect(checkImportLink("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp")).toMatchObject({ ok: false, error: expect.stringMatching(/doesn't point to a file/) });
    expect(checkImportLink("https://example.org/sermon")).toMatchObject({ ok: false, error: expect.stringMatching(/direct link/) });
    expect(checkImportLink("http://example.org/a.mp4")).toMatchObject({ ok: false, error: expect.stringMatching(/https/) });
    expect(checkImportLink("http://127.0.0.1:8000/a.mp4", { allowHttp: true }).ok).toBe(true);
    expect(checkImportLink("ftp://example.org/a.mp4", { allowHttp: true }).ok).toBe(false);
  });

  it("makes a title from the file name", () => {
    expect(titleFromLink("Sunday_Service-14.mp4", "Dropbox")).toBe("Sunday Service 14");
    expect(titleFromLink("video.mp4", "Google Drive")).toBe("Video from Google Drive");
  });
});

describe("safeNext", () => {
  it("only allows paths on this site", () => {
    expect(safeNext("/dashboard?import=https%3A%2F%2Fdrive.google.com")).toBe("/dashboard?import=https%3A%2F%2Fdrive.google.com");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "/a\nb", undefined, 5]) {
      expect(safeNext(bad)).toBe("/dashboard");
    }
  });

  it("adds next only when it isn't the default", () => {
    expect(withNext("/login", "/dashboard")).toBe("/login");
    expect(withNext("/login", "/dashboard?import=x")).toBe("/login?next=%2Fdashboard%3Fimport%3Dx");
  });
});
