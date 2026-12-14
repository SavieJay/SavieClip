# SavieClip product spec (v0.2)

SavieClip turns long videos (sermons, podcasts, livestreams, lectures) into short vertical clips with karaoke captions and branding, then schedules them to every social channel. It matches everything LyrClip offers, and is built around fixing the pain points in `research.md`.

SavieClip has its own name, brand, design and copy. It matches LyrClip's **features**; it does not copy LyrClip's look, text or code.

## 1. Feature parity with LyrClip (must-have)

| # | Feature | Notes |
|---|---|---|
| F1 | Upload long video, up to 4 hours | Resumable upload; also import by link (see D7) |
| F2 | AI picks the best moments | See D1 for how SavieClip does it better |
| F3 | Word-level karaoke captions | Style presets, font, colour, position, highlight colour |
| F4 | Face-tracking vertical reframe | 9:16, 1:1, 4:5, 16:9 outputs |
| F5 | Brand kit | Logo, colours, fonts, intro/outro cards, watermark position |
| F6 | Content calendar + scheduled publishing | Exact-minute publishing, timezone-aware |
| F7 | Publish to YouTube (Shorts), TikTok, Instagram (Reels), Facebook, X | Official APIs only |
| F8 | Chrome extension | Send a Google Drive, Dropbox or direct video link to SavieClip in one click. On YouTube pages, explain the YouTube Studio download instead (YouTube's terms don't allow apps to download videos, even the owner's) |
| F9 | Many languages, including Yoruba, Igbo, Hausa, Pidgin, English | Captions and AI picks in each |
| F10 | Free tier + paid tiers + trial | See D2 for pricing approach |

## 2. Differentiators: one for each pain point

**D1. Clip picks you can trust (fixes P2)**
- **"Why this clip"** for every pick: the hook, the payoff and a one-line summary, instead of a bunched-up virality number.
- **Sentence-safe cuts**: start and end snap to sentence boundaries; one-click "extend by a sentence" either side.
- **No near-duplicates**: overlapping picks are merged before you see them.
- **"Find me a clip about…"**: type a topic or quote and get matching moments.
- **Learns from you**: clips you export or delete improve future picks for your account.

**D2. Honest billing (fixes P1, P6)**
- **One-click cancel** in settings; no emails, no retention maze.
- **Credits never vanish**: unused credits stay usable after cancelling; projects stay downloadable for 90 days.
- **You never pay for failures**: a failed or stalled job refunds its credits automatically.
- **Pay on export, not on upload**: finding clips and previewing them is free; you pay when you export.
- **Free tier without traps**: 1080p and no 3-day expiry. A small corner watermark is the free-tier limit.

**D3. Built for long sermons and talks (fixes P3)**
- **Chapters first**: a 90-minute video is split into sections (worship, reading, sermon points, altar call) before clips are picked.
- **Context check**: flags clips that could change meaning when cut ("this sentence depends on the one before it").
- **Scripture detection**: recognises references ("John 3:16") and can add a scripture card to the clip.
- **Review queue**: clips can need a pastor's or producer's approval before they're scheduled.

**D4. Captions that are right the first time (fixes P4)**
- **Custom vocabulary**: pastor names, church name, ministry terms, local names and slang. Taught once, used on every video.
- **Low-confidence words highlighted** so you proofread only what needs it.
- **Fix once, fixed everywhere**: editing the transcript updates every clip made from it.
- **Mixed-language captions**: English with Pidgin and Yoruba in the same sentence, which is how people actually speak.

**D5. Posting you can rely on (fixes P5)**
- **Posting health panel**: each connected account shows whether its login is valid and when it expires.
- **Warnings before tokens expire**, by email and WhatsApp, with a one-tap reconnect.
- **Automatic retries** with a clear reason when a post fails; nothing fails silently.
- **"Send to my phone" fallback**: when a platform blocks auto-posting, the clip and caption go to your phone ready to post by hand.

**D6. Made for Nigeria (fixes P7)**
- **Naira pricing through Paystack**: card, bank transfer and USSD. Dollar pricing through Stripe for everyone else.
- **Data saver**: low-resolution previews, and editing happens on the server so the full video is never downloaded again.
- **Upload once, from anywhere**: resumable uploads that survive dropped connections.

**D7. Import without uploading (fixes P7)**
- Import from YouTube **for channels you own and have connected** (checked through YouTube sign-in), so you don't spend data re-uploading what's already online. Also import from Google Drive and Dropbox links.
- Importing other people's videos is not offered: it breaks YouTube's terms and copyright.

**D8. Speaker control (fixes P8)**
- Choose who stays in frame for each clip, or use a split-screen layout for two speakers.

## 3. Proposed tech stack (recommendation, not final)

| Part | Choice | Why |
|---|---|---|
| Web app | Next.js + TypeScript + Tailwind | One codebase for the marketing site, dashboard and editor |
| Database | Postgres (Supabase or any host) | One database for app data and the job queue |
| Auth | better-auth, inside the app | Runs anywhere, including locally; Google sign-in can be added later |
| Video storage | Cloudflare R2 | No download fees, which matters for video |
| Job queue | A Postgres table (`FOR UPDATE SKIP LOCKED`) | Retries, back-off and crash recovery without a separate Redis service |
| Video worker | Python + FFmpeg + MediaPipe | Cutting, caption burn-in, face tracking |
| Transcription | Speech-to-text API with word timestamps and custom vocabulary | Evaluate on real Yoruba, Igbo, Hausa and Pidgin samples before choosing |
| Clip picking | An LLM (for example Claude via the Anthropic API) reading the transcript | Writes the "why this clip" reasons and topic search |
| Payments | Paystack (NGN) + Stripe (USD) | |
| Publishing | Official YouTube, TikTok, Meta (Instagram/Facebook) and X APIs | Each needs a developer app; TikTok and Meta need an app review |
| Extension | Chrome Manifest V3 | |

## 4. Build order

**Decided:** both audiences (churches and podcasters) from the start; prices in naira and dollars from day one.

Stages 1 to 4 are built; see the status table in the main README. Decided in stage 3: the brand kit stays on every plan (paid plans remove the corner mark and add minutes); changing plan starts the new plan at once and stops the old one renewing, keeping both payments' minutes, so no proration is needed; naira buyers can pay one month at a time by transfer or USSD, because Paystack can only renew card payments. Decided in stage 4: TikTok posts go to the creator's inbox until TikTok audits the app; a post the worker lost track of mid-upload is reported, never retried, so nothing posts twice; "send to my phone" also covers WhatsApp Status, which has no posting API; warnings appear in the app (email and WhatsApp alerts wait for a provider).

1. **Core loop**: sign up → upload → transcribe → AI picks with reasons → preview → export MP4 with karaoke captions. _This is the product; everything else builds on it._
2. **Editor**: trim to sentences, caption styles, transcript editing, brand kit, reframe and speaker choice, aspect ratios.
3. **Billing**: free tier, Paystack + Stripe, credits that refund on failure, one-click cancel.
4. **Publishing**: connect accounts, calendar, scheduled posts, health panel, retries, send-to-phone.
5. **Long-form and church tools**: chapters, context check, scripture cards, approval queue, custom vocabulary.
6. **Chrome extension** and import from Google Drive, Dropbox or a video link. No YouTube download (YouTube's terms); YouTube links get the Studio download steps.
7. **Teams**: workspaces, roles, multiple brand kits.

## 5. What the owner needs to set up (later, with the cloud environment)

Accounts and API keys, each added through the environment's secure credential form, never committed to the repo:
- Supabase project, Cloudflare R2 bucket, Redis (for example Upstash)
- Speech-to-text provider key; LLM provider key
- Paystack and Stripe keys
- Google Cloud project (YouTube Data API), TikTok developer app, Meta developer app, X developer account
- A domain and email sender (for example Resend)

## 6. Open questions for the owner

1. Is the first audience **churches**, **podcasters**, or both equally? This changes which differentiators come first.
2. Hosting budget per month during testing?
3. Naira-first pricing, or dollars and naira from day one?
4. Should the 5–10 user interviews happen before building differentiators, or alongside?
