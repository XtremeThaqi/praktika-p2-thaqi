# Day 8 progress — shopping cart and customization

Day 8 was initially implemented on top of the Day 7 public-menu branch while PR #7 was still in progress. The original Day 8 PR (#8) was merged into `feat/day-07-public-menu`, not into `main`, so it did not deliver Day 8 to the default branch. PR #10 subsequently merged a revert branch whose tree matched the pre-revert `main` tree. Day 8 was then reapplied on top of the post-Day-9 `main` through PR #11 and merged on November 17, 2026 at commit `68f89c960c11ae6d04acfe082c030f44b63413db`. **The current `main` contains Day 8 and Day 9 together.**

## Implemented

- Existing product detail dialog handles distinct required and optional choices, quantity, live integer-cent price, notes, add/edit actions, accessible focus handling and explicit branch replacement.
- One-branch cart context with bounded, versioned local persistence; canonical line merging; edit, quantity, remove and clear operations.
- `/cart` review page with live quote, stale-item feedback, price-change acknowledgment, loading/error/empty states and a route back to the branch menu. No ordering action is offered.
- Read-only, rate-limited server quote endpoint using persisted product prices, branch eligibility and `MenuPrice`, with strict payload validation and per-line errors. No migration or order write.

## Verification

- SQLite `php artisan test --compact`: **108 tests, 567 assertions passed**.
- Isolated MariaDB `praktika_p2_test`, `php vendor/bin/phpunit -c phpunit.mariadb.xml`: **108 tests, 567 assertions passed**.
- Frontend `npm test`: **6 tests passed**; `npm run lint` passed; TypeScript and Vite production build passed. Laravel Pint passed.
- Real Chromium against the isolated `praktika_p2_test` fixture: opened published menus, exercised a required choice, configured Margherita to €23.00 for two, added another dish, confirmed €32.00 server subtotal, edited choices, changed quantity, removed a line, and restored the cart after reload. Cross-branch keep/replace preserved the decision. A live test-only price change showed the updated €3.00 price and required acknowledgment. Suspending that fixture branch removed the subtotal and showed a retryable error. The clear-cart confirmation and empty state worked.
- Browser layout checks at 390, 768 and 1440px had no horizontal overflow; the dialog stayed inside the viewport and its primary action remained visible. Keyboard checks confirmed initial focus, Shift+Tab wrapping, Escape dismissal and focus restoration. No unexpected page exception was observed.
- The empty-404 cart error fallback was fixed before final validation.
- Original Day 8 CI: [run 43887240777](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/43887240777) passed all three jobs on `1ca6454`.
- Day 8 mainline reapplication: [run 44099669180](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/44099669180) passed all three jobs.
- Combined Day 8 + Day 9 branch: [run 44100948524](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/44100948524) passed all three jobs on `2c8509e`.
- Post-merge `main`: [run 44101616113](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/44101616113) passed all three jobs on merge commit `68f89c9`.

## Scope and limits

Cart content remains local to one browser. A quote is a current review, not a price guarantee. Day 8 does not create orders, reserve pickup capacity, collect payment, or run kitchen workflows. These capabilities are addressed by later implementation phases. No development database reset or destructive migration was run.
