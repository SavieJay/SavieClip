// Decides what SavieClip can do with a web address. Keep in step with web/src/lib/import-link.ts.

export const DEFAULT_APP = "https://savieclip.netlify.app";

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;

/** The YouTube video id in a watch, share, Shorts, live or Studio link, or null. */
export function youtubeId(url) {
  const host = url.hostname.replace(/^www\.|^m\./, "");
  if (host === "youtu.be") return url.pathname.slice(1).split("/")[0] || null;
  if (host === "youtube.com" || host === "studio.youtube.com" || host === "youtube-nocookie.com") {
    const v = url.searchParams.get("v");
    if (v) return v;
    const m = url.pathname.match(/^\/(?:shorts|live|embed|video)\/([\w-]{6,})/);
    return m ? m[1] : null;
  }
  return null;
}

/**
 * kind: "import" (SavieClip can fetch it), "youtube" (it can't; show the Studio download steps),
 * or "other" (nothing to send).
 */
export function classify(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { kind: "other" };
  }
  if (!/^https?:$/.test(url.protocol)) return { kind: "other" };
  const host = url.hostname.toLowerCase();
  if (/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(host)) {
    const id = youtubeId(url);
    return { kind: "youtube", id, studio: id ? `https://studio.youtube.com/video/${id}/edit` : "https://studio.youtube.com/" };
  }
  if (host === "drive.google.com" || host === "drive.usercontent.google.com") {
    return /\/file\/d\/[\w-]{10,}|[?&]id=[\w-]{10,}/.test(url.href)
      ? { kind: "import", source: "Google Drive", url: url.href }
      : { kind: "other", hint: "Open the video itself in Google Drive (not a folder), then try again." };
  }
  if (/(^|\.)dropbox\.com$/.test(host) && /\/(s|scl)\//.test(url.pathname)) {
    return { kind: "import", source: "Dropbox", url: url.href };
  }
  if (url.protocol === "https:" && VIDEO_EXT.test(url.pathname)) return { kind: "import", source: host, url: url.href };
  return { kind: "other" };
}

export function importPage(app, url) {
  return `${app.replace(/\/+$/, "")}/dashboard?import=${encodeURIComponent(url)}`;
}

export async function appUrl() {
  const { app } = await chrome.storage.sync.get({ app: DEFAULT_APP });
  return app || DEFAULT_APP;
}
