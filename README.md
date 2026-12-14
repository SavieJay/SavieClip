# SavieClip

Turn long videos (sermons, podcasts, livestreams, lectures) into short vertical clips with word-by-word captions. Every clip comes with the reason it was picked, clips never cut mid-sentence, and you only pay for what you export.

- [`docs/research.md`](docs/research.md): what LyrClip offers and what users of AI clipping tools complain about, with sources.
- [`docs/product-spec.md`](docs/product-spec.md): the full feature list, how SavieClip fixes each complaint, and the build order.

## What's built (stages 1 to 6: the core loop, the editor, billing, publishing, church tools and imports)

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
| Chapters: the video as a table of contents (worship, prayer, readings, sermon points, altar call…); clips grouped by chapter, "find clips in this chapter"; worship, announcements and offering skipped when picking | ✅ with Claude; a simpler splitter without a key |
| Scripture cards: "John 3:16", "Romans 8, 28", "First Corinthians thirteen verse four" shown on screen when said; KJV or Berean Standard Bible, edit the wording or hide a card | ✅ bundled public-domain text, no key needed |
| Approval before posting: send a clip as a link (WhatsApp or copy), the reviewer approves or asks for changes from their phone with no account; posting locked until approved, edits need a fresh look | ✅ |
| Monthly plans: Paystack (naira, card) and Stripe (dollars) | ✅ built and tested with simulated payments; needs live test keys before launch |
| One-month passes in naira by card, bank transfer or USSD (no auto-renew) | ✅ same |
| Minute packs; minutes never expire, even after cancelling | ✅ |
| One-click cancel and resume; plan lasts to the end of the paid period | ✅ |
| Free plan topped up to 15 minutes every month | ✅ |
| Billing page: plan, minutes history, payments | ✅ |
| Renewal reminder emails | ⏳ needs an email provider |
| Connect YouTube, TikTok, Facebook Pages, Instagram (professional) and X | ✅ built; each needs a developer app (and app review for TikTok and Meta) before it can be tried |
| Schedule a clip to several accounts at once, in your own time zone; edit, move, cancel | ✅ |
| Calendar: coming up, posted, and a "needs attention" list with the reason each post failed | ✅ |
| Automatic retries for temporary trouble; no retries for refused posts; a post never goes out twice | ✅ |
| Account health: sign-ins renewed before they run out, warnings before a post would fail, "Check now" | ✅ |
| Notifications in the app for posted, failed and expiring | ✅ (email and WhatsApp alerts need a provider) |
| Send to my phone: QR code opens the video and caption on a phone, no sign-in; share straight to WhatsApp Status | ✅ |
| Import from a Google Drive, Dropbox or direct video link: the server copies it, so nobody spends their own data re-uploading | ✅ |
| Chrome extension: one click on a Drive or Dropbox video (or right-click a link) opens SavieClip with the link filled in | ✅ load unpacked from `extension/`; not yet on the Chrome Web Store |
| YouTube import | ❌ on purpose: YouTube's terms don't allow apps to download videos, even from your own channel. On a YouTube link the app and extension show how to download it from YouTube Studio instead |
| Teams (several people on one account) | ⏳ stage 7 |

## Deploying

See [docs/DEPLOY.md](docs/DEPLOY.md): Netlify for the web app, Neon for the database, and a Docker container for the worker (free on Oracle Cloud's Always Free VM). In production, the worker sleeps between jobs so Neon's free database can pause.

## How it fits together

```
web/      Next.js app: pages, API, auth (better-auth), uploads. Owns the database schema.
worker/   Python worker: ffmpeg, transcription, clip picking (Claude), caption rendering.
          Claims jobs from a Postgres table (FOR UPDATE SKIP LOCKED); no Redis needed.
scripts/  dev.sh (runs both) and e2e-smoke.mjs (browser test of the whole flow).
design-system/savieclip/MASTER.md   The design system: colours, type, components, rules.
.claude/skills/ui-ux-pro-max/       UI/UX design skill (MIT, from nextlevelbuilder/ui-ux-pro-max-skill).
.claude/skills/{redesign-screen,search,best-practices,plain-writing}/   Mobbin skills (MIT, from mobbin/skills). They need the Mobbin MCP: add the Mobbin plugin or connector on claude.ai.
```

## Design

The interface follows `design-system/savieclip/MASTER.md`, which was put together with the UI UX Pro Max skill (in `.claude/skills/`, so Claude Code sessions in this repo load it automatically). In short:

- **Look.** Light and warm, with a bento grid on the landing page and flat cards in the app. Video sits on a dark "stage". Headings use Outfit and body text uses Rubik; icons come from lucide.
- **Colour.** Text-bearing orange is `#c93a17` (5.1:1 on white). The brighter `#f2542d` ("flame") is decorative only, because white text on it fails WCAG AA. Status colours are the `ok`, `warn` and `bad` tokens, and a status is never shown by colour alone.
- **Layout.** A sidebar on desktop; on phones, a top bar and a bottom nav of five items ("More" holds Billing, Settings, Pricing and Sign out). Touch targets are at least 40px, most of them 44px. Body text is at least 14px, and form fields are 16px on phones so iOS doesn't zoom. Motion respects reduced-motion settings.
- **Tokens and utilities** (`btn-*`, `card`, `tile`, `field`, `chip`, `eyebrow`) live in `web/src/app/globals.css`. Use them rather than raw colours.

Videos go straight from the browser to storage (Cloudflare R2 in production) with signed URLs, so they never pass through the web server.

**Framing.** When a preview is made, the worker samples the clip four times a second, finds faces with the YuNet model (OpenCV, CPU), joins them into people and stores the result on the clip. Each render then chooses a layout for its shape: follow one speaker with a calm camera (it only moves when they near the edge of the shot), split the screen for two people far apart, show the whole frame over a blurred copy for a group, or centre when nobody is found. The user can override this per clip.

**Billing.** Paystack and Stripe webhooks are turned into a few provider-neutral events (`web/src/lib/billing/core.ts`), so both follow the same rules. Every grant is keyed by the provider's payment reference and the ledger rejects a second grant with the same key. The return page also asks the provider directly, so a plan appears straight away even if a webhook is late.

**Publishing.** A scheduled post is a row with a version number, and a `publish_post` job queued for its time. Moving, editing or cancelling a post bumps the version, so a job queued for the old version does nothing. Failures come in three kinds: the account needs reconnecting (the account is flagged, no retry), the platform refused the post (the reason is shown, no retry), or temporary trouble (retried for about 15 minutes, then reported). A post the worker lost track of mid-upload is reported, not retried, so it can't go out twice. A `check_accounts` job runs every 6 hours: it renews sign-ins, notices revoked access and warns about posts due in the next 48 hours. Sign-in tokens are stored encrypted (AES-256-GCM with `TOKEN_ENCRYPTION_KEY`). Platform code is in `worker/savieclip_worker/publishing/`; none of it has been run against the real platforms yet.

**Previews stay current.** Anything that changes how a clip looks (trim, framing, a caption fix, the brand kit) bumps the clip's preview revision and queues a new preview; a render only publishes if its revision is still the latest.

**Bundled assets** (in `worker/savieclip_worker/`): caption fonts under the SIL Open Font License (`fonts/`), all checked for Yoruba, Igbo and Hausa letters; the YuNet face model under the MIT licence (`models/`); the King James Version and the Berean Standard Bible (public domain) for scripture cards (`bible/`, see its README). The test face in `worker/tests/fixtures/` is a public-domain NASA photo.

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

```bash
node --test extension/classify.test.mjs
```

The worker tests include a full pipeline run (generated video → transcript → clips → previews → 1080p export → refund) against Postgres and ffmpeg.

With the app running, the browser smoke test signs up, uploads, trims, searches, exports and downloads:

```bash
node scripts/e2e-smoke.mjs path/to/test-video.mp4
```

It also upgrades, renews, cancels, resumes and buys minutes, and connects test channels, posts, schedules, fixes a refused post, handles revoked access and opens the send-to-phone page, then checks chapters on a 17-minute service, scripture cards, the approval round trip, and importing from a link. Run the app and worker with `BILLING_FAKE=true`, `SOCIAL_FAKE=true` and `IMPORT_ALLOW_PRIVATE_HOSTS=1` (simulated payments, a "Test channel" platform, and imports from the test's own local file server). A production build refuses all three unless `ALLOW_TEST_MODES_IN_PRODUCTION=yes-for-local-testing` is set, which is only for testing a production build on your own machine.

The web tests include the billing rules against the test database: every payment grants its minutes exactly once, however often a provider repeats a webhook.

## Keys you'll need for real use

Add these as secrets, never in the repo:
- **Speech-to-text:** an OpenAI-compatible transcription key (`TRANSCRIBE_PROVIDER=openai`). Test it on real Yoruba, Igbo, Hausa and Pidgin recordings before launch.
- **Anthropic API key** for Claude clip picking.
- **Cloudflare R2** bucket and keys (`STORAGE_DRIVER=s3`), with CORS allowing PUT from your site and exposing `ETag`.
- **Postgres** (Supabase or similar).
- **Paystack** secret key (`PAYSTACK_SECRET_KEY`). Plans are created in Paystack automatically from the prices in `web/src/lib/pricing.ts`. Set the webhook URL to `<your site>/api/billing/webhook/paystack`. The Paystack integration hasn't been run against Paystack yet: test every flow with `sk_test_` keys first (monthly card plan, one-month pass by transfer and USSD, a pack, cancel, resume, a renewal).
- **`TOKEN_ENCRYPTION_KEY`**: a long random string that encrypts social sign-ins. Set it before connecting any account, and keep it: changing it disconnects everyone.
- **Social platforms**, each with the redirect URL `<your site>/api/social/<name>/callback`:
  - YouTube: a Google Cloud project with the YouTube Data API (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`; redirect name `youtube`). Until Google audits the project, uploads are private-only.
  - TikTok: a developer app with Login Kit and the Content Posting API (`TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`). Posts go to the creator's TikTok inbox to finish in the app; set `TIKTOK_DIRECT_POST=1` once TikTok has audited the app.
  - Facebook and Instagram: a Meta app with the permissions in `web/src/lib/social/oauth.ts` approved in App Review (`META_APP_ID`, `META_APP_SECRET`; redirect name `meta`). Both fetch videos from a link, so storage must be R2 (or reachable from the internet).
  - X: a developer app with OAuth 2.0 (`X_CLIENT_ID`, `X_CLIENT_SECRET`) on a plan that allows media upload.
- **Stripe** secret key and webhook signing secret (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`); the events to send are listed in `.env.example`.
