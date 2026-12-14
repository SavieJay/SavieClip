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
  features: string[];
  highlight?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Try it on your next video",
    price: { NGN: 0, USD: 0 },
    exportMinutes: 15,
    features: [
      "15 export minutes a month",
      "Unlimited clip finding and previews",
      "1080p exports with a small corner mark",
      "Clips never expire",
    ],
  },
  {
    id: "creator",
    name: "Creator",
    tagline: "For podcasters and solo creators",
    price: { NGN: 9_900, USD: 9 },
    exportMinutes: 120,
    features: ["120 export minutes a month", "No watermark", "Brand kit", "Custom vocabulary"],
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Post every day, everywhere",
    price: { NGN: 24_900, USD: 24 },
    exportMinutes: 400,
    features: [
      "400 export minutes a month",
      "Scheduling to YouTube, TikTok, Instagram, Facebook and X",
      "Posting health alerts",
      "Priority processing",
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
      "1,000 export minutes a month",
      "Approval queue before posting",
      "Scripture cards and sermon chapters",
      "Up to 5 team members",
    ],
  },
];
