# AI Working Rules — SalaryHub

## 1. Coding & Tech Stack Rules
- **Stack:** Vanilla HTML5, Vanilla CSS3, Vanilla JavaScript (ES6+), Node.js (test runner / utility scripts).
- **Styling:** Vanilla CSS (`style.css`), Glassmorphism dark/light mode system. Do NOT introduce TailwindCSS or heavy CSS frameworks unless requested.
- **Client-Side Data & Optional Push Backend:** Payroll, expense, history, PIN, and OT answer data stay 100% in `localStorage`. The optional Web Push backend (`api/push/*.js`, `lib/push.js`, `@vercel/blob`, GitHub Actions cron) stores only push subscription data, reminder time, timezone, and rate limits. Do NOT add other external cloud/backend APIs or databases without permission.
- **PWA & Offline:** Preserve Service Worker (`sw.js`) and PWA manifest (`manifest.json` / `manifest.webmanifest`) integrity. Core assets must work offline.

## 2. Testing Requirements
- Run regression tests using `npm test` (7 core suites) or `npm run test:all` (all 11 suites) before concluding non-trivial changes.
- Existing regression suites (in `tests/` directory, 11 files):
  - Core (`npm test` — 7 suites): `phase1-regression.test.js`, `phase2-regression.test.js`, `phase3-regression.test.js`, `pwa-pin-regression.test.js`, `new-features.test.js`, `salary-ui-regression.test.js`, `web-push.test.js`
  - Additional (`npm run test:all` only — 4 suites): `phase2-dataflow.test.js`, `phase3-dataflow.test.js`, `delete-expense-regression.test.js`, `expense-input-focus-regression.test.js`

## 3. Important Constraints & Protected Files
- `app.js`: Core calculation engine and state management. Exercise caution when editing payroll formula functions (`calculatePayroll`).
- `sw.js`: Cache versioning must be updated when core assets change.
- Do NOT delete or rewrite user data schemas in `localStorage` without backwards compatibility.
