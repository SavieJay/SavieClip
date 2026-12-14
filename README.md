# SavieClip

Turn long videos (sermons, podcasts, livestreams, lectures) into short vertical clips with word-by-word captions. Every clip comes with the reason it was picked, clips never cut mid-sentence, and you only pay for what you export.

- [`docs/research.md`](docs/research.md): what LyrClip offers and what users of AI clipping tools complain about, with sources.
- [`docs/product-spec.md`](docs/product-spec.md): the full feature list, how SavieClip fixes each complaint, and the build order.

## What's built (stage 1: the core loop)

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
| Naira and dollar pricing (naira for Nigerian visitors) | ✅ display; payments not wired yet |
| Settings: words to get right, default language, currency | ✅ |
| Face-tracking reframe | ⏳ stage 2 (centre crop for now) |
| Brand kit, scripture cards, chapters, approval queue | ⏳ stages 2 and 5 |
| Paystack + Stripe billing, one-click cancel | ⏳ stage 3 |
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

## Keys you'll need for real use

Add these as secrets, never in the repo:
- **Speech-to-text:** an OpenAI-compatible transcription key (`TRANSCRIBE_PROVIDER=openai`). Test it on real Yoruba, Igbo, Hausa and Pidgin recordings before launch.
- **Anthropic API key** for Claude clip picking.
- **Cloudflare R2** bucket and keys (`STORAGE_DRIVER=s3`), with CORS allowing PUT from your site and exposing `ETag`.
- **Postgres** (Supabase or similar).
