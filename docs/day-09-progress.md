# Day 9 progress — customer profile

Day 9 adds self-service display-name management to the existing authenticated account page. The branch was created from the latest `origin/main` (`69c14eb`), which contains the merged Day 7 work. Day 8 remains an independent open PR at the time of implementation; Day 9 does not alter or merge it.

## Implemented

- `PATCH /api/auth/profile` requires the existing Sanctum session and CSRF protection.
- The request allowlist accepts only `name`. It trims surrounding whitespace and validates a non-empty 2–160 character result.
- The server uses the authenticated session user, returns the existing `AuthProfile` shape, and leaves email, administrator access, staff memberships, branch assignments and roles untouched.
- `/account` now includes a real profile form with read-only email, field-level errors, disabled duplicate-submit protection, saving state, success feedback and recoverable network/session errors.
- AuthContext synchronizes the returned profile globally, so the account page and existing navigation update without a reload.

## Verification

- Focused authentication suite: **10 tests, 74 assertions passed** before the final whitespace regression assertion was added.
- Frontend TypeScript build and existing frontend tests passed. Lint initially reported a state-sync warning; the unnecessary effect was removed and the check is rerun before commit.
- Full SQLite and isolated MariaDB suites, Pint, final browser checks and CI are recorded after the final implementation commit.

## Deferred

Email changes, email verification, password changes, password reset, phone/address fields, orders and payment remain outside Day 9.
