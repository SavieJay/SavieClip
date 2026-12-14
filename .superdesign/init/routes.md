# Routes

File-based routing (Next.js App Router, `web/src/app`). Signed-in pages render `AppHeader` (sidebar shell) themselves; `/login` and `/signup` use `AuthLayout`; `/`, `/pricing`, `/a/[token]`, `/p/[token]` are public.

| Path | File | Summary |
|---|---|---|
| `/a/[token]` | `web/src/app/a/[token]/page.tsx` | Public approval page for a reviewer (phone-first). |
| `/accounts` | `web/src/app/accounts/page.tsx` | Connected social accounts and health. |
| `/billing/fake-checkout` | `web/src/app/billing/fake-checkout/page.tsx` |  |
| `/billing` | `web/src/app/billing/page.tsx` | Plan, minutes ledger, payments. |
| `/billing/return` | `web/src/app/billing/return/page.tsx` |  |
| `/brand` | `web/src/app/brand/page.tsx` | Brand kit form with live caption preview. |
| `/calendar` | `web/src/app/calendar/page.tsx` | Scheduled/posted/failed posts by day. |
| `/dashboard` | `web/src/app/dashboard/page.tsx` | Signed-in home: stat tiles, New project card (upload a file / import from a link tabs), project list. |
| `/login` | `web/src/app/login/page.tsx` | Login |
| `/notifications` | `web/src/app/notifications/page.tsx` | Notification list. |
| `/p/[token]` | `web/src/app/p/[token]/page.tsx` | Public send-to-phone page: video + caption, share to WhatsApp. |
| `/` | `web/src/app/page.tsx` | Marketing landing page: hero, bento feature grid, pricing teaser, footer. |
| `/pricing` | `web/src/app/pricing/page.tsx` | Plans in naira or dollars, packs. |
| `/projects/[id]` | `web/src/app/projects/[id]/page.tsx` | Project editor: processing steps, topic search, chapters, clip cards (video preview, why-this-clip, scripture, framing, trim, export, approval, schedule). |
| `/settings` | `web/src/app/settings/page.tsx` | Vocabulary, language, scripture, approval settings. |
| `/signup` | `web/src/app/signup/page.tsx` | Sign up |

API routes live under `web/src/app/api/**/route.ts` (JSON, not UI).
