export type Currency = "NGN" | "USD";

/**
 * Picks the currency to show a visitor. Nigeria gets naira; everyone else dollars.
 * Uses the hosting provider's country header when there is one (Vercel, Cloudflare),
 * then the browser's language (en-NG, yo-NG, ...). Users can always switch.
 */
export function currencyFromHeaders(headers: Pick<Headers, "get">): Currency {
  const country =
    headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry") ?? headers.get("x-country");
  if (country) return country.toUpperCase() === "NG" ? "NGN" : "USD";
  const lang = headers.get("accept-language") ?? "";
  return /(^|[,\s])[a-z]{2,3}-NG\b/i.test(lang) ? "NGN" : "USD";
}

export function formatMoney(amount: number, currency: Currency): string {
  return new Intl.NumberFormat(currency === "NGN" ? "en-NG" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}
