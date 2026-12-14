# Pages (UI dependency trees; server/data modules under src/lib and src/db omitted except UI data like pricing/options)

## /
Entry: web/src/app/page.tsx
Dependencies:
- web/src/components/logo.tsx

## /dashboard
Entry: web/src/app/dashboard/page.tsx
Dependencies:
- web/src/components/app-header.tsx
  - web/src/components/logo.tsx
  - web/src/components/nav-links.tsx
  - web/src/components/notification-bell.tsx
- web/src/components/new-project.tsx
  - web/src/lib/options.ts
- web/src/components/status-badge.tsx

## /projects/[id]
Entry: web/src/app/projects/[id]/page.tsx
Dependencies:
- web/src/components/app-header.tsx
  - web/src/components/logo.tsx
  - web/src/components/nav-links.tsx
  - web/src/components/notification-bell.tsx
- web/src/components/project-view.tsx
  - web/src/components/approval-panel.tsx
  - web/src/components/chapter-list.tsx
  - web/src/components/scripture-panel.tsx
  - web/src/lib/options.ts
  - web/src/components/schedule-dialog.tsx
    - web/src/components/phone-panel.tsx
  - web/src/components/status-badge.tsx

## /pricing
Entry: web/src/app/pricing/page.tsx
Dependencies:
- web/src/components/app-header.tsx
  - web/src/components/logo.tsx
  - web/src/components/nav-links.tsx
  - web/src/components/notification-bell.tsx
- web/src/components/pricing-table.tsx
  - web/src/lib/pricing.ts
  - web/src/components/checkout-button.tsx

## /billing
Entry: web/src/app/billing/page.tsx
Dependencies:
- web/src/components/app-header.tsx
  - web/src/components/logo.tsx
  - web/src/components/nav-links.tsx
  - web/src/components/notification-bell.tsx
- web/src/components/page-header.tsx
- web/src/components/subscription-card.tsx
- web/src/lib/pricing.ts

## /calendar
Entry: web/src/app/calendar/page.tsx
Dependencies:
- web/src/components/app-header.tsx
  - web/src/components/logo.tsx
  - web/src/components/nav-links.tsx
  - web/src/components/notification-bell.tsx
- web/src/components/auto-refresh.tsx
- web/src/components/page-header.tsx
- web/src/components/calendar-view.tsx
  - web/src/components/phone-panel.tsx

## /brand
Entry: web/src/app/brand/page.tsx
Dependencies:
- web/src/components/app-header.tsx
  - web/src/components/logo.tsx
  - web/src/components/nav-links.tsx
  - web/src/components/notification-bell.tsx
- web/src/components/brand-form.tsx
  - web/src/lib/options.ts
- web/src/components/page-header.tsx

## /settings
Entry: web/src/app/settings/page.tsx
Dependencies:
- web/src/components/app-header.tsx
  - web/src/components/logo.tsx
  - web/src/components/nav-links.tsx
  - web/src/components/notification-bell.tsx
- web/src/components/page-header.tsx
- web/src/components/settings-form.tsx
  - web/src/lib/options.ts
  - web/src/components/scripture-panel.tsx

## /a/[token]
Entry: web/src/app/a/[token]/page.tsx
Dependencies:
- web/src/components/approval-form.tsx
- web/src/components/logo.tsx

## /p/[token]
Entry: web/src/app/p/[token]/page.tsx
Dependencies:
- web/src/components/logo.tsx
- web/src/components/phone-share.tsx

