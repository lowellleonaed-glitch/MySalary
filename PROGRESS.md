# Project Progress

## Current Status
- All 10 regression test suites pass via `npm run test:all` (exit 0, last verified 2026-12-16). `npm test` runs 6 core suites, including the salary UI regression.
- Latest salary-tab UI polish round (cache `salaryhub-v58`) is complete in the working tree and awaiting review/commit. No commit or push has been made for this round.
- App remains 100% client-side/local-first with `localStorage`; no backend, cloud sync, or new dependencies were added.
- Backup Export/Import (JSON) remains permanently removed.
- Savings Goal tracker (card/form) was removed previously and is not part of the current feature set.
- Manual verification on a real iPhone Safari is still NOT done.

## Completed
### Salary tab UI polish (2026-12-16, uncommitted working tree)
- `index.html`: moved the total revenue highlight card (`.salary-total-card` with `#tableTotalRevenue`) above `#salaryMobileCards` and `#salaryBreakdownTable`.
- `app.js`: mobile salary cards now get `.has-value` when `item.val > 0` and `.is-zero` when zero; added `.salary-card-foot` with the "รวม" label and amount.
- `style.css`: added dark/light rules for `.has-value`, `.is-zero`, icon accents, card footer, total revenue card, and `.panel-header .pill-info`; kept light-theme overrides after dark base rules. Audit follow-up: mobile card badge now wraps instead of truncating, and `.is-zero` no longer stacks opacity so zero amounts keep at least 4.5:1 contrast in both themes.
- `sw.js`: bumped `CACHE_NAME` from `salaryhub-v54` to `salaryhub-v58`; rebuilt `www/` so it matches root.
- `tests/salary-ui-regression.test.js`: covers total-card ordering, unique ids, runtime render states/footer/table/total updates, semantic CSS checks (state/theme rules, override order, computed contrast, badge wrapping), root `STATIC_ASSETS` existence, and root-vs-www `CACHE_NAME`/build sync. When `www/` is absent (ignored in git, not built yet) the www checks are skipped with an explicit message; when `www/` exists, mismatches fail.
- `package.json`: added the new test to `test` and `test:all`.

### Earlier completed
- Features currently in the app: payroll calculation for the 16th-15th pay period, shift/OT calendar and daily OT prompt, half-day leave deductions, social security cap, Thai PIT (PND.91 estimator) in Settings, expense tracking with doughnut/bar chart, annual history/summary, local PIN lock with auto-lock, offline PWA.
- Removed the unused backup export/import feature and dead backup payload functions; synced regression tests and README.
- Removed the Savings Goal card/form; stale README claims were cleaned in this round.

## Recent Changes
- `index.html`, `app.js`, `style.css`, `sw.js`: salary tab total revenue card position, mobile card states/footer, CSS polish, cache `salaryhub-v58`.
- `tests/salary-ui-regression.test.js`: new focused regression suite (10th suite in `test:all`).
- `package.json`: wired `salary-ui-regression.test.js` into `test` (6 suites) and `test:all` (10 suites).
- `www/`: regenerated with `npm run build` and matches root.
- `README.md`: removed stale Savings Goal/Savings Tracker claims and documented `npm test` vs `npm run test:all`.
- `WORK_LOG.md`: added the 2026-12-16 entry, including the Audit notes follow-up.

## Next
- Manual verification on iPhone Safari (PWA install / Home Screen icon / salary tab mobile cards in dark and light themes) is still NOT done.
- Review and commit the working tree changes when the owner approves (do not commit/push without approval).
- Future roadmap: Excel/CSV export, cloud sync, shift management, advanced tax planning (see `docs/HANDOVER.md`).
