# SavieClip design system

## Product
SavieClip turns long sermons, podcasts and talks into short vertical clips (captions, scripture cards, chapters, approval links, scheduling). Audience: churches, podcasters, creators in Nigeria and worldwide; prices in naira and dollars. Key pages: landing, pricing, login/sign-up, dashboard (projects), project editor (clip list + phone preview), brand kit, calendar, accounts, billing, notifications, settings, public phone share page.

## Visual identity (keep — do not change)
- Light theme. Page background paper #f5f5f4, text ink #0c0a09, secondary ink-soft #57534e, borders line #e7e5e4.
- Brand (text-bearing: buttons, links) #c93a17, hover brand-dark #a92f11, tint brand-soft #fdeee9.
- Flame #f2542d and glow #ffd400 are decorative only (logo, highlights, gradients behind no text).
- Violet #6d28d9 / violet-soft #f1ebfd only for AI features (topic search, chapters, "why this clip").
- Stage #18181b for video surfaces/dark sections. Status: ok #15803d, warn #b45309, bad #b91c1c.
- Fonts: Outfit (headings, 600–800, tight tracking) and Rubik (body 400–600). No other fonts.
- Radius: cards rounded-3xl/2xl, buttons pill rounded-full, inputs rounded-xl.
- Shadows: card = 0 1px 2px + 0 4px 16px ink 4%; lift = 0 2px 4px 6% + 0 12px 32px 8%.
- Icons: lucide (stroke 2). Never emoji.
- Logo: flame rounded square with white play triangle and yellow glow dot, plus "SavieClip" wordmark.
- Touch targets ≥44px. Container max-w-6xl, px-5 / lg:px-10.

## Motion (the goal of this redesign: premium, modern, lively — not static)
- Entrances: blur-rise (opacity 0→1, translateY 16px→0, blur 8px→0, 600–800ms, cubic-bezier(.2,.7,.2,1)), staggered 60–90ms.
- Scroll reveals for sections; count-up numbers; shimmer "sheen" on processing text.
- Hover: buttons lift 1–2px with shadow, press scale .97; cards lift + soft shadow; magnetic primary CTA.
- Ambient: slow gradient/aurora glow of flame→glow behind hero (decorative), marquee of audience logos/words, floating phone mockups with gentle bob, animated caption words highlighting karaoke-style.
- Glass surfaces (white/70 + backdrop blur) for floating chips and sticky nav.
- Always honour prefers-reduced-motion (no movement, instant states).
