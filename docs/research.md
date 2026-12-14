# SavieClip research: what LyrClip does and what users of clipping tools complain about

_Researched 14 December 2026._

## 1. What LyrClip is

LyrClip (lyrclip.com, run by SelahBit Group LTD, built in Nigeria) is an **AI clipping tool**. It is not a lyric-video maker. You give it a long video (a sermon, podcast, livestream or lecture). It finds the best moments, cuts them into vertical short clips, adds karaoke-style captions and your branding, and schedules them to social channels.

**Limits of this research:** lyrclip.com could not be opened from the research environment because its host is not on the network allowlist. Everything below comes from search-engine summaries of its homepage, About page and Chrome Web Store listing. Items marked _(verify)_ need a manual check on the live site.

### Features LyrClip states publicly

| Area | What LyrClip says it does |
|---|---|
| Input | Long videos up to **4 hours**: sermons, podcasts, streams, lectures |
| AI moment picking | "AI finds the best moments" in the long video |
| Captions | **Word-level karaoke captions** (each word highlights as it is spoken) |
| Reframing | **Face-tracking speaker crop** from landscape to vertical |
| Branding | Adds your branding to clips _(verify: logo, colours, fonts, intro/outro?)_ |
| Scheduling | **Content calendar** that publishes "at the exact scheduled minute" |
| Publishing | YouTube, TikTok, Instagram, Facebook, X ("more coming") |
| Chrome extension | "LyrClip Clipper" (v1.1.0, July 2026): clip and schedule straight from a YouTube watch page; needs a LyrClip account |
| Languages | "Dozens of languages", including **Yoruba, Igbo, Hausa and Pidgin** as well as English |
| Pricing (conflicting) | Homepage data: **Starter free** (3 clips a month), **Pro $29/month** (unlimited clips), **Studio $79/month** (larger organisations), 14-day Studio trial with no card. About page: **first 8 render minutes free, then pay only for the clips you export**. |

**Unknown and worth checking by hand:** the clip editor (trim, caption editing, layouts), team seats and roles, export resolution, watermark on the free tier, storage and retention, the API, and payment methods (naira or dollars, Paystack or Stripe).

## 2. What users complain about in this category

Sources are review sites, Trustpilot summaries, comparison blogs and vendor blogs for OpusClip, Klap, Vizard, Submagic, Choppity, Sermon Clips, Pastors.ai and others. **Many sources are affiliated with a competing tool**, and Reddit, G2 and Capterra threads did not come up directly, so treat this as a strong list of leads, not measured data. The pain points below are ordered by how often and how consistently they appeared.

### P1. Billing traps (the biggest source of anger)
- Charged after cancelling, a hidden cancel button, and emailing support for days to cancel (OpusClip, Klap, Submagic).
- **Unused paid credits lost** when a subscription ends; **projects locked** after cancelling (OpusClip, Vizard).
- **Credits burned on failed or unusable runs**, with a hidden refund path (OpusClip). Credits are spent on upload, before you know whether the results are any good (Klap).

### P2. The AI picks bad clips, and the "virality score" doesn't help
- Scores bunch together (every clip 80–99), so they don't separate good from bad; some users found low-scoring clips beat the "winners."
- "32 clips from one video, 5 worth posting."
- **Clips start a beat after the hook or end before the thought finishes**; mid-sentence cuts and awkward pauses.
- **Near-duplicate clips** from the same section (Vizard); picks feel generic.

### P3. Long-form content (sermons) is badly served
- Most tools are tuned for 10–30 minute videos; sermons run 45–90+ minutes.
- Clips taken out of context can **change the meaning** of a sermon or scripture. Reviewers say a person should check every clip before it goes out.
- Church media teams reject more AI clips from general tools than from church-specific ones.

### P4. Caption errors, worst outside English
- General transcription trips on **pastor names, scripture references and church terms**.
- Caption accuracy is "significantly worse" in non-English languages. Nigerian guides say **Pidgin captions need careful proofreading**, and no tool publishes accuracy figures for Yoruba, Igbo, Hausa or Pidgin.

### P5. Auto-posting fails silently
- Posts fail because of **expired login tokens** (Instagram) or platform errors ("YouTube returned no upload URL").
- TikTok direct posting needs an app audit; some tools tell users to download and post by hand.
- Coverage is patchy (some schedulers skip Facebook or X; one posts to YouTube but not Shorts).

### P6. Stingy free tiers
- Watermarks, 720p exports, and clips that **expire after 3 days** (OpusClip, Vizard).

### P7. Africa-specific friction
- Most tools **bill in US dollars**, and Nigerian cards fail or are limited depending on the bank.
- **Mobile data is expensive** (one guide assumes about ₦1,500 per GB; an hour of footage can be about 10 GB), so uploading a 90-minute sermon is costly and slow.
- Tools that do well locally offer **naira pricing through Paystack (card, bank transfer, USSD)** and a data-saver mode.

### P8. Wrong speaker in frame _(weak evidence)_
- One review lists auto-reframe "cropping the wrong person on multi-speaker podcasts" as a recurring issue; others praise reframing. Worth handling, not worth leading with.

## 3. What this means for SavieClip

LyrClip already covers some of these: Nigerian languages, pay-per-export, a Chrome extension. To stand out, SavieClip has to go further on the problems nobody has solved. Those are **trustworthy clip picks, honest billing, caption accuracy in Nigerian languages, reliable posting, and low data use**. See `product-spec.md` for how each one is handled.

**Before building the differentiators, validate them.** Talk to 5–10 real users (church media teams and Lagos podcasters) and ask which of P1–P8 hurts most.

## Sources

LyrClip
- [LyrClip homepage](https://lyrclip.com/) · [About LyrClip](https://lyrclip.com/about) · [LyrClip Clipper, Chrome Web Store](https://chromewebstore.google.com/detail/lyrclip-clipper/mbbgndbakemakehpmkkndmchbegcbnab)

Billing, credits and clip quality
- [OpusClip on Trustpilot (NZ)](https://nz.trustpilot.com/review/opus.pro) · [Trustpilot (BE)](https://nl-be.trustpilot.com/review/opus.pro) · [Trustpilot (IE)](https://ie.trustpilot.com/review/opus.pro)
- [OpusClip complaints: 11 issues documented (SaaSFlags)](https://saasflags.com/products/opusclip/complaints)
- [Opus Clip problems and limitations (BrandBoostLeo)](https://brandboostleo.com/blog/opus-clip-problems)
- [OpusClip reviews: the good, bad and ugly (eesel)](https://www.eesel.ai/blog/opusclip-reviews)
- [OpusClip review: 32 clips, 5 worth posting (AI Alleyway)](https://aialleyway.com/opusclip-review/)
- [OpusClip review: uneven picks (rend.ai)](https://rend.ai/blog/opus-clip-review)
- [Opus Clip review 2026 (Ssemble)](https://www.ssemble.com/blog/opus-clip-review-2026) · [ScaleReach review](https://www.scalereach.ai/blog/opus-clip-review) · [Javi's review](https://javisreview.com/review/opusclip-review-2026/)
- [Best AI clipping tools compared (Reap)](https://reap.video/blog/best-ai-clipping-tools) · [ShortTrim ranking](https://shorttrim.com/blog/best-ai-video-clipping-tools) · [TikFuel ranking](https://tikfuel.com/best-ai-clipping-tools/) · [Klap cost per clip (AdTestBench)](https://adtestbench.com/tools/klap/)

Sermons and church media
- [11 best sermon clip makers (Choppity)](https://www.choppity.com/blog/best-sermon-short-clips-makers-generators/)
- [AI sermon clip tools compared (WorshipMetrics)](https://worshipmetrics.com/kb/articles/ai-sermon-clip-tools-compared/)
- [Best church media tools 2026 (SermonTranscription)](https://sermon-transcription.com/blog/best-church-media-tools-2026)
- [Best AI sermon clip makers: prices and free plans (ChurchMediaKit)](https://churchmediakit.com/blog/best-ai-sermon-clip-makers-for-churches)
- [Pastors.AI review (LearnOfChrist)](https://learnofchrist.com/resources/pastors-ai)

Posting and free tiers
- [Which AI clip tools auto-post (ScaleReach)](https://www.scalereach.ai/blog/auto-post-clips-to-tiktok-instagram-youtube/)
- [Clip tools that schedule posts (QuickReel)](https://quickreel.io/blog/best-clip-tools-with-scheduling)
- [Free AI clipping tools, no-watermark options (Ssemble)](https://www.ssemble.com/blog/best-free-ai-clipping-tools-2026)
- [AI video free-tier limits and watermarks (Nesyona)](https://nesyona.com/articles/ai-video-tool-free-tier-limits-watermarks-2026)

Nigeria
- [Navigating AI video costs for Nigerian creators (Afrigen)](https://www.afrigen.com.ng/blog/navigating-ai-video-costs-for-nigerian-creators)
- [AI tools for Nigerian content creators (Naija AI)](https://naijaai.com.ng/ai-for-content-creators-nigeria/)
- [Best AI tools Nigerian YouTubers use (Gumta)](https://gumta.com/guides/best-ai-tools-nigerian-youtubers-are-using-to-create-content)
- [AI video generator for Nigerian creators (M&R Edge Studios)](https://michelleandrichedgestudio.com/nigeria)
