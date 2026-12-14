/**
 * Links a video can be imported from instead of uploaded. Mirrors worker/savieclip_worker/importer.py,
 * which does the download; this side only decides whether a link is worth queueing and names its source.
 */

export type LinkCheck = { ok: true; source: string; filename: string } | { ok: false; error: string };

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;

export const YOUTUBE_HELP =
  "YouTube doesn't let apps download videos, even from your own channel. In YouTube Studio, open the video, " +
  "choose ⋮ then Download, and upload the file here. On a slow connection, upload it to Google Drive first and paste the Drive link.";

/** `allowHttp` is only for local tests, which serve files over plain http (IMPORT_ALLOW_PRIVATE_HOSTS=1). */
export function checkImportLink(raw: string, { allowHttp = false } = {}): LinkCheck {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, error: "That isn't a web address. Copy the link from your browser's address bar or the share button." };
  }
  if (url.protocol !== "https:" && !(allowHttp && url.protocol === "http:")) return { ok: false, error: "Only secure (https://) links can be imported." };
  const host = url.hostname.toLowerCase();

  if (/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(host)) return { ok: false, error: YOUTUBE_HELP };
  if (host === "drive.google.com" || host === "docs.google.com" || host === "drive.usercontent.google.com") {
    if (!/\/file\/d\/[\w-]{10,}|[?&]id=[\w-]{10,}/.test(url.href)) {
      return { ok: false, error: "That Google Drive link doesn't point to a file. Open the video in Drive, choose Share, then Copy link." };
    }
    return { ok: true, source: "Google Drive", filename: "video.mp4" };
  }
  if (/(^|\.)dropbox(usercontent)?\.com$/.test(host)) {
    const name = decodeURIComponent(url.pathname.split("/").pop() ?? "");
    return { ok: true, source: "Dropbox", filename: VIDEO_EXT.test(name) ? name : "video.mp4" };
  }
  const name = decodeURIComponent(url.pathname.split("/").pop() ?? "");
  if (VIDEO_EXT.test(name)) return { ok: true, source: host, filename: name };
  return {
    ok: false,
    error: "We can import from Google Drive, Dropbox, or a direct link to a video file (ending in .mp4, .mov, .webm or .mkv).",
  };
}

/** A title from the link, for when the user doesn't type one. */
export function titleFromLink(filename: string, source: string) {
  const base = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return base && base !== "video" ? base : `Video from ${source}`;
}
