import type { Platform } from "@/db/schema";

/** What the scheduling form needs to know about each platform. Shared by the browser and server. */
export const PLATFORMS: Record<Platform, { label: string; captionLimit: number; title?: { limit: number } }> = {
  youtube: { label: "YouTube", captionLimit: 5000, title: { limit: 100 } },
  tiktok: { label: "TikTok", captionLimit: 2200 },
  facebook: { label: "Facebook", captionLimit: 63206 },
  instagram: { label: "Instagram", captionLimit: 2200 },
  x: { label: "X", captionLimit: 280 },
  test: { label: "Test channel", captionLimit: 2200 },
};

/** Problems with a caption for the chosen platforms, in plain words (empty when it fits everywhere). */
export function captionProblems(caption: string, platforms: Platform[]): string[] {
  const out: string[] = [];
  for (const p of new Set(platforms)) {
    const { label, captionLimit } = PLATFORMS[p];
    if (caption.length > captionLimit) out.push(`${label} allows ${captionLimit} characters; this caption has ${caption.length}.`);
  }
  if (platforms.includes("instagram") && (caption.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0) > 30) {
    out.push("Instagram allows at most 30 hashtags.");
  }
  return out;
}
