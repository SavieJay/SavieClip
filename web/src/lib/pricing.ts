import type { Currency } from "./currency";

/*
 * PLACEHOLDER PRICES: set real ones before launch.
 * Naira prices are set on their own, not converted from dollars,
 * so they stay stable when the exchange rate moves.
 *
 * Allowance is export minutes per month. Finding and previewing clips is always free;
 * only exporting the final video uses allowance, and failed exports are refunded.
 */
export type Plan = {
  id: "free" | "creator" | "pro" | "ministry";
  name: string;
  tagline: string;
  price: Record<Currency, number>;
  exportMinutes: number;
  /** Features marked `soon` aren't built yet and are shown as "coming soon", never sold as ready. */
  features: { text: string; soon?: boolean }[];
  highlight?: boolean;
};

export type PaidPlan = Plan & { id: Exclude<Plan["id"], "free"> };

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Try it on your next video",
    price: { NGN: 0, USD: 0 },
    exportMinutes: 15,
    features: [
      { text: "Topped up to 15 export minutes every month" },
      { text: "Unlimited clip finding and previews" },
      { text: "Face-tracked framing, caption editor, brand kit" },
      { text: "Sermon chapters, scripture cards and approval links" },
      { text: "Scheduling to YouTube, TikTok, Instagram, Facebook and X" },
      { text: "1080p exports with a small corner mark" },
      { text: "Clips never expire" },
    ],
  },
  {
    id: "creator",
    name: "Creator",
    tagline: "For podcasters and solo creators",
    price: { NGN: 9_900, USD: 9 },
    exportMinutes: 120,
    features: [
      { text: "120 export minutes a month, kept if you cancel" },
      { text: "No corner mark" },
      { text: "Everything in Free" },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Post every day, everywhere",
    price: { NGN: 24_900, USD: 24 },
    exportMinutes: 400,
    features: [
      { text: "400 export minutes a month, kept if you cancel" },
      { text: "No corner mark" },
      { text: "Everything in Free, including scheduling and posting health alerts" },
    ],
    highlight: true,
  },
  {
    id: "ministry",
    name: "Ministry & Teams",
    tagline: "Churches and media teams",
    price: { NGN: 59_000, USD: 59 },
    exportMinutes: 1_000,
    features: [
      { text: "1,000 export minutes a month, kept if you cancel" },
      { text: "No corner mark" },
      { text: "Everything in Free, including approval links, scripture cards and sermon chapters" },
      { text: "Up to 5 team members", soon: true },
    ],
  },
];

export const paidPlan = (id: string): PaidPlan | undefined =>
  PLANS.find((p): p is PaidPlan => p.id === id && p.id !== "free");

/** Order of plans, for "highest plan wins" when two overlap during a change of plan. */
export const PLAN_RANK: Record<Plan["id"], number> = { free: 0, creator: 1, pro: 2, ministry: 3 };

/** One-off top-ups for when a month runs short. Minutes never expire. PLACEHOLDER PRICES. */
export type Pack = { id: "m60" | "m300"; minutes: number; price: Record<Currency, number> };

export const PACKS: Pack[] = [
  { id: "m60", minutes: 60, price: { NGN: 5_900, USD: 6 } },
  { id: "m300", minutes: 300, price: { NGN: 24_900, USD: 24 } },
];

export const pack = (id: string) => PACKS.find((p) => p.id === id);

/** Prices above are whole naira and dollars; providers want kobo and cents. */
export const minorUnits = (amount: number) => Math.round(amount * 100);
