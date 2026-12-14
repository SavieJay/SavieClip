# SavieClip

Turn long videos (sermons, podcasts, livestreams, lectures) into short vertical clips with word-by-word captions. Every clip comes with the reason it was picked, clips never cut mid-sentence, and you only pay for what you export.

- [`docs/research.md`](docs/research.md): what LyrClip offers and what users of AI clipping tools complain about, with sources.
- [`docs/product-spec.md`](docs/product-spec.md): the full feature list, how SavieClip fixes each complaint, and the build order.

## What's built (stages 1 to 3: the core loop, the editor and billing)

Sign up → upload → transcribe → AI picks clips with reasons → preview → trim → export with karaoke captions → download.

| Feature | Status |
|---|---|
| Accounts (email and password) | ✅ |
| Resumable upload of videos up to 4 hours (8 MB parts, picks up after a dropped connection) | ✅ |
| Transcription with word timings, custom vocabulary, Pidgin hint | ✅ needs a speech-to-text key (demo transcript without one) |
| AI clip picks with hook, payoff and reason; context warnings | ✅ Claude with a key; built-in picker without one |
| Clips snap to whole sentences; near-duplicates merged | ✅ |
| "Find a clip about…" topic search | ✅ |
| Trim or extend by whole sentences | ✅ |
| Light 360p previews (data saver) | ✅ |
| Export 1080p in 9:16, 1:1 or 16:9 with 3 caption styles | ✅ |
| Pay on export; failed exports refunded automatically and only once | ✅ |
| Naira and dollar pricing (naira for Nigerian visitors) | ✅ |
| Settings: words to get right, default language, currency | ✅ |
| Face-tracked framing: follows the speaker, split screen for two people, whole frame over blur for groups | ✅ runs on CPU, no key needed |
| Choose who stays in frame for each clip (people shown as thumbnails) | ✅ |
| Brand kit: caption font, colours and position, logo, end card, with a live preview | ✅ |
| Caption editor: fix a sentence once and every clip using it updates; corrections can join your word list | ✅ |
| "No captions" option | ✅ |
| Scripture cards, chapters, approval queue | ⏳ stage 5 |
| Monthly plans: Paystack (naira, card) and Stripe (dollars) | ✅ built and tested with simulated payments; needs live test keys before launch |
| One-month passes in naira by card, bank transfer or USSD (no auto-renew) | ✅ same |
| Minute packs; minutes never expire, even after cancelling | ✅ |
| One-click cancel and resume; plan lasts to the end of the paid period | ✅ |
| Free plan topped up to 15 minutes every month | ✅ |
| Billing page: plan, minutes history, payments | ✅ |
| Renewal reminder emails | ⏳ needs an email provider |
| Scheduling and posting to social platforms | ⏳ stage 4 |
| Chrome extension, YouTube import | ⏳ stage 6 |

## How it fits together

```
web/      Next.js app: pages, API, auth (better-auth), uploads. Owns the database schema.
worker/   Python worker: ffmpeg, transcription, clip picking (Claude), caption rendering.
          Claims jobs from a Postgres table (FOR UPDATE SKIP LOCKED); no Redis needed.
scripts/  dev.sh (runs both) and e2e-smoke.mjs (browser test of the whole flow).
```

Videos go straight from the browser to storage (Cloudflare R2 in production) with signed URLs, so they never pass through the web server.

**Framing.** When a preview is made, the worker samples the clip four times a second, finds faces with the YuNet model (OpenCV, CPU), joins them into people and stores the result on the clip. Each render then chooses a layout for its shape: follow one speaker with a calm camera (it only moves when they near the edge of the shot), split the screen for two people far apart, show the whole frame over a blurred copy for a group, or centre when nobody is found. The user can override this per clip.

**Billing.** Paystack and Stripe webhooks are turned into a few provider-neutral events (`web/src/lib/billing/core.ts`), so both follow the same rules. Every grant is keyed by the provider's payment reference and the ledger rejects a second grant with the same key. The return page also asks the provider directly, so a plan appears straight away even if a webhook is late.

**Previews stay current.** Anything that changes how a clip looks (trim, framing, a caption fix, the brand kit) bumps the clip's preview revision and queues a new preview; a render only publishes if its revision is still the latest.

**Bundled assets** (in `worker/savieclip_worker/`): caption fonts under the SIL Open Font License (`fonts/`), all checked for Yoruba, Igbo and Hausa letters; the YuNet face model under the MIT licence (`models/`). The test face in `worker/tests/fixtures/` is a public-domain NASA photo.

## Running it locally

Needs Node 22+, Python 3.11+, ffmpeg and Postgres 16.

```bash
cp .env.example .env
```

Fill in `BETTER_AUTH_SECRET` and `STORAGE_SIGNING_SECRET` (any random strings, e.g. from `openssl rand -hex 32`). Leave the AI keys empty to start: the app works with a demo transcript and the built-in picker.

```bash
createdb savieclip
```

```bash
(cd web && npm install)
```

```bash
(cd worker && python3 -m venv .venv && .venv/bin/pip install -e ".[dev]")
```

```bash
./scripts/dev.sh
```

Then open http://localhost:3000.

## Tests

```bash
(cd web && npm test && npm run typecheck && npm run lint)
```

```bash
createdb savieclip_test && (cd worker && .venv/bin/pytest)
```

The worker tests include a full pipeline run (generated video → transcript → clips → previews → 1080p export → refund) against Postgres and ffmpeg.

With the app running, the browser smoke test signs up, uploads, trims, searches, exports and downloads:

```bash
node scripts/e2e-smoke.mjs path/to/test-video.mp4
```

It also upgrades, renews, cancels, resumes and buys minutes, so run the app with `BILLING_FAKE=true` (simulated payments; the server refuses it in production).

The web tests include the billing rules against the test database: every payment grants its minutes exactly once, however often a provider repeats a webhook.

## Keys you'll need for real use

Add these as secrets, never in the repo:
- **Speech-to-text:** an OpenAI-compatible transcription key (`TRANSCRIBE_PROVIDER=openai`). Test it on real Yoruba, Igbo, Hausa and Pidgin recordings before launch.
- **Anthropic API key** for Claude clip picking.
- **Cloudflare R2** bucket and keys (`STORAGE_DRIVER=s3`), with CORS allowing PUT from your site and exposing `ETag`.
- **Postgres** (Supabase or similar).
- **Paystack** secret key (`PAYSTACK_SECRET_KEY`). Plans are created in Paystack automatically from the prices in `web/src/lib/pricing.ts`. Set the webhook URL to `<your site>/api/billing/webhook/paystack`. The Paystack integration hasn't been run against Paystack yet: test every flow with `sk_test_` keys first (monthly card plan, one-month pass by transfer and USSD, a pack, cancel, resume, a renewal).
- **Stripe** secret key and webhook signing secret (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`); the events to send are listed in `.env.example`.
