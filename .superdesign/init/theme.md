# Theme

## Part 1 — Token summary

Tailwind CSS v4, tokens in `@theme` in `web/src/app/globals.css` (no tailwind.config). Light theme only.

Colours:
- ink `#0c0a09` (text), ink-soft `#57534e` (secondary text), paper `#f5f5f4` (page background), line `#e7e5e4` (borders)
- brand `#c93a17` (buttons/links; white text 5.1:1), brand-dark `#a92f11` (hover), brand-soft `#fdeee9`
- flame `#f2542d` (decorative: logo/highlights only), glow `#ffd400` (logo dot/accents)
- violet `#6d28d9` / violet-soft `#f1ebfd` (AI features: topic search, chapters, "why this clip")
- stage `#18181b` (video surfaces), ok `#15803d`, warn `#b45309`, bad `#b91c1c`

Type: body font via next/font `--font-body`, headings `--font-heading` (`font-display` class), see layout.tsx below.
Radius: cards `rounded-3xl`/`rounded-2xl`, buttons pill `rounded-full`, fields `rounded-xl`.
Shadows: `shadow-card` (0 1px 2px / 0 4px 16px ink at 4%), `shadow-lift` (hover lift).
Spacing: Tailwind default 4px scale; pages `max-w-6xl px-5 py-8 lg:px-10 lg:py-10`.
Breakpoints: Tailwind defaults (sm 640, md 768, lg 1024, xl 1280); sidebar from `lg`.
Motion: currently minimal (`transition-colors duration-200`, spinner, pulse); `prefers-reduced-motion` honoured globally.
Touch targets: min 44px (`min-h-11`).

## Part 2 — Raw sources

### `web/src/app/globals.css`

```css
@import "tailwindcss";

/* Design tokens: see design-system/savieclip/MASTER.md */
@theme {
  --color-ink: #0c0a09;
  --color-ink-soft: #57534e;
  --color-paper: #f5f5f4;
  --color-line: #e7e5e4;
  /* Text-bearing brand colour (buttons, links): white on it is 5.1:1. */
  --color-brand: #c93a17;
  --color-brand-dark: #a92f11;
  --color-brand-soft: #fdeee9;
  /* Decorative brand colour: logo and highlights only, never under text. */
  --color-flame: #f2542d;
  --color-glow: #ffd400;
  --color-violet: #6d28d9;
  --color-violet-soft: #f1ebfd;
  --color-stage: #18181b;
  --color-ok: #15803d;
  --color-warn: #b45309;
  --color-bad: #b91c1c;
  --font-sans: var(--font-body), ui-sans-serif, system-ui, sans-serif;
  --font-display: var(--font-heading), var(--font-body), ui-sans-serif, system-ui, sans-serif;
  --shadow-card: 0 1px 2px rgb(12 10 9 / 0.04), 0 4px 16px rgb(12 10 9 / 0.04);
  --shadow-lift: 0 2px 4px rgb(12 10 9 / 0.06), 0 12px 32px rgb(12 10 9 / 0.08);
}

body {
  background: var(--color-paper);
  color: var(--color-ink);
  line-height: 1.5;
}

:where(a, button, [role="button"], input[type="checkbox"], input[type="radio"], select, summary, label[for]) {
  cursor: pointer;
}
:where(button:disabled, input:disabled) {
  cursor: not-allowed;
}

:focus-visible {
  outline: 2px solid var(--color-brand);
  outline-offset: 2px;
  border-radius: 6px;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}

@utility btn {
  @apply inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50;
}

@utility btn-primary {
  @apply btn bg-brand text-white shadow-sm hover:bg-brand-dark;
}

@utility btn-secondary {
  @apply btn bg-ink text-white hover:bg-ink/85;
}

@utility btn-ghost {
  @apply btn border border-line bg-white text-ink hover:border-ink/25 hover:bg-paper;
}

@utility btn-sm {
  @apply min-h-10 px-4 py-2 text-sm;
}

@utility card {
  @apply rounded-3xl border border-line bg-white shadow-card;
}

@utility tile {
  @apply rounded-3xl border border-line bg-white shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lift;
}

@utility field {
  @apply min-h-11 w-full rounded-[14px] border border-line bg-white px-3.5 py-2.5 text-base outline-none transition-colors duration-200 placeholder:text-ink-soft/70 focus:border-brand focus:ring-4 focus:ring-brand/15 sm:text-sm;
}

@utility label {
  @apply mb-1.5 block text-sm font-medium text-ink;
}

@utility eyebrow {
  @apply text-xs font-semibold tracking-[0.12em] text-ink-soft uppercase;
}

@utility chip {
  @apply inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold;
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@utility rise {
  animation: rise 450ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
}

/* Room for the app frame (components/app-header.tsx). */
@media (min-width: 1024px) {
  body:has(#app-sidebar) {
    padding-left: 16rem;
  }
}
@media (max-width: 1023.98px) {
  body:has(#app-bottom-nav) {
    padding-bottom: calc(4.5rem + env(safe-area-inset-bottom));
  }
}
```

### `web/src/app/layout.tsx`

```tsx
import type { Metadata } from "next";
import { Outfit, Rubik } from "next/font/google";
import "./globals.css";

// Outfit for headings, Rubik for text. latin-ext covers Yoruba, Igbo and Hausa letters.
const heading = Outfit({ variable: "--font-heading", subsets: ["latin", "latin-ext"], weight: ["600", "700", "800"] });
const body = Rubik({ variable: "--font-body", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: { default: "SavieClip: long videos into short clips", template: "%s · SavieClip" },
  description:
    "Turn sermons, podcasts and livestreams into captioned short clips. Every pick comes with a reason, and you only pay for what you export.",
};

export const viewport = { themeColor: "#f5f5f4" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
```

