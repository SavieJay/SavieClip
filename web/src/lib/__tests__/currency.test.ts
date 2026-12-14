import { describe, expect, it } from "vitest";
import { currencyFromHeaders, formatMoney } from "../currency";

const h = (init: Record<string, string>) => new Headers(init);

describe("currencyFromHeaders", () => {
  it("uses the hosting provider's country header first", () => {
    expect(currencyFromHeaders(h({ "x-vercel-ip-country": "NG", "accept-language": "en-US" }))).toBe("NGN");
    expect(currencyFromHeaders(h({ "cf-ipcountry": "GH", "accept-language": "en-NG" }))).toBe("USD");
  });
  it("falls back to a Nigerian browser language", () => {
    expect(currencyFromHeaders(h({ "accept-language": "en-GB,en;q=0.8,yo-NG;q=0.5" }))).toBe("NGN");
    expect(currencyFromHeaders(h({ "accept-language": "en-US,en;q=0.9" }))).toBe("USD");
    expect(currencyFromHeaders(h({}))).toBe("USD");
  });
});

describe("formatMoney", () => {
  it("formats naira and dollars without decimals", () => {
    expect(formatMoney(9900, "NGN")).toBe("₦9,900");
    expect(formatMoney(24, "USD")).toBe("$24");
  });
});
