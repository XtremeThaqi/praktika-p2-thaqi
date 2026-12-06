# Day 9 progress — customer profile

Day 9 adds self-service display-name management to the authenticated account page. It was merged into `main` through PR #9 on November 17, 2026 (merge commit `99891857d7598092d810d06247724c5435d155af`). The Day 9 branch started from the Day 7 baseline (`69c14eb`), before the Day 8 cart implementation had been integrated into `main`.

## Repository integration history

- PR #7 merged Day 7 public discovery and menus into `main` (merge commit `69c14eb`).
- PR #8 merged the original Day 8 cart into `feat/day-07-public-menu`, not into `main`.
- PR #10 merged a revert branch into `main`, but its tree matched the pre-Day-8 `main` source tree.
- PR #9 merged the Day 9 profile feature into `main` (merge commit `9989185`).
- PR #11 reapplied Day 8 on top of post-Day-9 `main` and merged successfully at `68f89c9`. Current `main` contains both Day 8 and Day 9. The authenticated `PATCH /api/auth/profile` route and public `POST /api/public/branches/{branch}/cart/quote` route are both present.

## Implemented

- `PATCH /api/auth/profile` requires the existing Sanctum session and CSRF protection.
- The request allowlist accepts only `name`. It trims surrounding whitespace and validates a non-empty 2–160 character result.
- The server uses the authenticated session user, returns the existing `AuthProfile` shape, and leaves email, administrator access, staff memberships, branch assignments and roles untouched.
- `/account` includes a profile form with read-only email, validation, duplicate-submit protection, saving state, success feedback and recoverable network/session errors.
- AuthContext synchronizes the returned profile globally, so the account page and navigation update without a reload.

## Verification on the Day 9 implementation

- SQLite: **106 tests, 535 assertions passed**.
- Isolated MariaDB `praktika_p2_test`: **106 tests, 535 assertions passed**.
- Laravel Pint passed.
- Frontend: **2 tests passed**; lint and production build passed.
- Browser checks covered login, account load, normalized save, immediate heading update, invalid-name feedback, read-only email, logout/re-login, keyboard focus, and 390/768/1440px layouts.
- [CI run 44093364937](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/44093364937) passed all three jobs on implementation commit `c01b526`.
- [CI run 44099158210](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/44099158210) passed all three jobs on the Day 9 documentation follow-up commit `379d94c`.
- [Post-merge `main` CI run 44101616113](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/44101616113) passed all three jobs after Day 8 and Day 9 were integrated.

The implementation adds no database migration.

## Deferred

Email changes, email verification, password changes, password reset, phone/address fields, order placement and payment remain outside Day 9.
