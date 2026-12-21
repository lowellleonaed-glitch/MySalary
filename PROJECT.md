# SalaryHub — Project Overview

## Purpose
SalaryHub is a privacy-first personal payroll and expense management Progressive Web App (PWA) with an optional Android wrapper (Capacitor) and optional Web Push outside-app OT reminders. It specializes in Thai labor payroll rules: shift/OT recording (16th-15th pay period), half-day leave deductions, social security cap, Thai Personal Income Tax (P.N.D.91 progressive rate estimation), expense budgeting, and local PIN security.

## Technology Stack
- **Frontend:** Vanilla HTML5, Vanilla CSS3, Vanilla ES6+ JavaScript
- **PWA:** Service Worker (`sw.js`), Web App Manifest (`manifest.json` / `manifest.webmanifest`), Offline Cache
- **Storage:** Browser `localStorage` for all payroll, expense, history, PIN, and OT answer data (privacy-first)
- **Optional Push Backend:** Vercel Serverless Functions (`api/push/*.js`), `lib/push.js`, `web-push`, `@vercel/blob` (private JSON state `salaryhub/push/state.json`), GitHub Actions cron (`.github/workflows/push-dispatch.yml`)
- **Mobile Wrapper:** Capacitor 8 (`capacitor.config.json`, `scripts/build-www.js`, `www/`, `android/`)
- **Runtime / Test:** Node.js (v16+) test runner with custom regression scripts

## Architecture & Important Files
- `index.html`: UI views (Overview, Payroll, Expenses, Analytics, Settings, PIN overlay modal)
- `style.css`: Glassmorphism theme, dark/light color palette (#0b101e, #00f5d4, #00bbf9), responsive mobile layouts
- `app.js`: Payroll calculation (`calculatePayroll`), calendar sync, local storage state store, OT prompt, Web Push client
- `sw.js`: Service worker caching core static assets for offline PWA operation + Web Push handlers (`salaryhub-v67`)
- `api/push/`, `lib/push.js`: Optional Vercel serverless Web Push endpoints (`public-key`, `subscribe`, `unsubscribe`, `resubscribe`, `test`, `dispatch`)
- `vercel.json`, `.vercelignore`, `.github/workflows/push-dispatch.yml`: Deployment config and 15-minute push dispatch scheduler
- `capacitor.config.json`, `android/`, `scripts/build-www.js`: Capacitor Android wrapper and `www/` build script
- `manifest.json`, `manifest.webmanifest`: Web app manifests with icon configurations
- `icons/`: Icon assets (`icon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, iOS splash screens)
- `scripts/`: Utility scripts (`scripts/build-www.js`, `scripts/generate-icons.js`, `scripts/generate-icons.py`)
- `tests/`: 11 regression and dataflow test suites (`npm test` runs 7 core suites, `npm run test:all` runs all 11)
- `data/`: Reference data (`excel_data.txt`, `เงินเดือน.xlsx`)
- `docs/HANDOVER.md`: Comprehensive business logic, formula reference, and architecture guide

## Important Constraints
- Core payroll/expense features work 100% offline using `localStorage`.
- Optional Web Push sends only push subscription data (`endpoint`, `keys`), reminder time, timezone, and enabled state to Vercel; never payroll, expense, history, or OT answer data.
- All payroll calculations must match existing business rules and pass automated regression tests.
