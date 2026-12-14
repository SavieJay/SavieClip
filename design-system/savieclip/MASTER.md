# SavieClip design system (master)

Source of truth for the web app's look. Page files in `pages/` override this where they exist.
Built with the UI UX Pro Max skill (searches listed at the end); where its results disagreed, the
choice and the reason are written down.

## Direction

- **Product profile:** creator tool ("Creator Economy Platform" + "Productivity Tool" rows).
- **Style:** Bento Box Grid for the landing page and overview screens (modular cards, varied
  spans, 16–24px radius, soft shadows); flat with micro-interactions inside the app. Vibrant colour
  is used in blocks and highlights, not as neon backgrounds: the audience includes churches, and
  long editing sessions need calm surfaces.
- **Mode:** light. Video sits on a dark "stage" surface (from the "Short Video Editor" palette), so
  clips look the way they will on a phone.
- **Rejected:** glassmorphism (blur over video is costly on low-end Android, the main audience
  device); pink-on-pink creator palette (maroon body text on pink fails the calm/trust need of
  churches); dark mode by default (listed as an anti-pattern for this profile).

## Colour (Tailwind tokens in `web/src/app/globals.css`)

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `ink` | #0C0A09 | text, dark surfaces | 19:1 on white |
| `ink-soft` | #57534E | secondary text | 7.0:1 on paper |
| `paper` | #F5F5F4 | page background | |
| `line` | #E7E5E4 | borders | |
| `brand` | #C93A17 | buttons, links, focus ring (text-bearing brand colour) | white on it 5.1:1 |
| `brand-dark` | #A92F11 | button hover | |
| `flame` | #F2542D | decoration only: logo, highlights, chart marks. Never under text. | 3.45:1 with white: fails for text |
| `glow` | #FFD400 | karaoke highlight, small accents on dark | |
| `violet` | #6D28D9 | "AI" moments (why this clip, find a clip) | white on it 7.1:1 |
| `stage` | #18181B | video surfaces | |
| `ok` / `warn` / `bad` | #15803D / #B45309 / #B91C1C | status text | ≥ 5:1 on white |

The previous primary button (white on #F2542D) measured 3.45:1 and failed WCAG AA; fixed by `brand`.

## Type

- **Headings:** Outfit 600/700/800. **Body:** Rubik 400/500/600 (pairing "Startup Bold").
- Both loaded with `latin` and `latin-ext` for Yoruba, Igbo and Hausa names in the UI.
- Base 16px, line-height 1.5; nothing under 12px.

## Shape, space, motion

- Radius: cards 24px (`rounded-3xl`), controls fully rounded, fields 14px.
- Spacing: Tailwind 4px scale; sections 64–96px on the landing page, 24–32px in the app.
- Motion 4/10: 150–250ms colour/shadow transitions, hover lift on bento tiles, a one-off
  staggered reveal on the landing page. `prefers-reduced-motion` turns all of it off.

## Components

- Buttons: `btn-primary`, `btn-secondary`, `btn-ghost`; min height 44px (`btn-sm` 40px for dense
  rows). Every icon-only button has an aria-label.
- Icons: Lucide (SVG, 1.75 stroke). No emoji as icons.
- Focus: 2px `brand` ring with offset on every interactive element (`:focus-visible`).
- Navigation: sidebar on desktop; on phones a top bar plus a bottom bar with 5 items
  (Projects, Calendar, Accounts, Brand, More). The old header hid all navigation on phones.

## Pre-delivery checklist

- [ ] Contrast 4.5:1 for text, 3:1 for UI boundaries
- [ ] Touch targets ≥ 44px on phone layouts
- [ ] Visible focus on keyboard navigation
- [ ] Reduced motion respected
- [ ] 375 / 768 / 1440 widths checked, no horizontal scroll
- [ ] No emoji icons; cursor-pointer on clickables

## Searches run

`"AI video clipping SaaS creators churches podcasters" --design-system`,
`"creator economy short video editor" --design-system`, `"video editing creator tool" --domain product`,
`"video creator content tool" --domain color`, `"bold energetic creator modern" --domain typography`,
`"bento box grid" --domain style`, `"vibrant block-based" --domain style`,
`"mobile bottom navigation app shell" --domain ux`.
