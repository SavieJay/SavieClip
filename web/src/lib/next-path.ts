/**
 * Where to go after logging in. Only paths on this site are allowed ("/dashboard?import=…"), never another
 * site ("//evil.example", "/\\evil.example" or "https://…"), so a shared link can't send someone elsewhere.
 */
export function safeNext(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string" || value.length > 2048) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  return value;
}

export function withNext(path: string, next: string | null | undefined) {
  return next && next !== "/dashboard" ? `${path}?next=${encodeURIComponent(next)}` : path;
}
