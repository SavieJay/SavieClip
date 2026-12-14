# Extractable components

#### Layout Components

## AppShell (AppHeader)
- Source: `web/src/components/app-header.tsx` (+ `nav-links.tsx`)
- Category: layout
- Description: Signed-in shell — desktop left sidebar with logo, nav, "N export min left" pill; mobile top bar with minutes chip + bell and a bottom tab bar
- Extractable props: activeItem (string: projects|calendar|accounts|brand|billing|settings|pricing, default "projects"), minutesLeft (number, default 314), unreadCount (number, default 0)
- Hardcoded: logo, nav labels and lucide icons, all CSS

## AuthLayout
- Source: `web/src/components/auth-layout.tsx`
- Category: layout
- Description: Split login/sign-up layout with brand panel
- Extractable props: mode (string: login|signup, default "login")
- Hardcoded: copy, logo, CSS

## PageHeader
- Source: `web/src/components/page-header.tsx`
- Category: layout
- Description: Eyebrow + large display title + optional actions for app pages
- Extractable props: eyebrow (string), title (string)
- Hardcoded: CSS

#### Basic Components

## Logo
- Source: `web/src/components/logo.tsx`
- Category: basic
- Description: Flame rounded-square play mark with glow dot + "SavieClip" wordmark
- Extractable props: dark (boolean, default false)
- Hardcoded: mark SVG, wordmark

## StatusBadge
- Source: `web/src/components/status-badge.tsx`
- Category: basic
- Description: Pill with icon + label for project status (uploading, queued, importing, transcribing, picking, ready, failed)
- Extractable props: status (string, default "ready")
- Hardcoded: labels, icons, colours

## ClipCard
- Source: `web/src/components/project-view.tsx` (ClipCard)
- Category: basic
- Description: 9:16 video preview card with duration chip, title, range, why-this-clip panel, scripture panel, framing chips, trim buttons, Export/Post
- Extractable props: title (string), duration (string), showScripture (boolean, default false)
- Hardcoded: button labels, icons, CSS

## Buttons / Card / Field / Chip (CSS utilities)
- Source: `web/src/app/globals.css` (`btn`, `btn-primary`, `btn-secondary`, `btn-ghost`, `btn-sm`, `card`, `field`, `label`, `chip`)
- Category: basic
- Description: Pill buttons, white rounded cards with soft shadow, rounded inputs, small pills
- Extractable props: none
- Hardcoded: all CSS
