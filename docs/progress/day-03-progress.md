# Day 3 progress — November 12, 2026

## Implemented

- Installed Sanctum and configured cookie-based stateful SPA requests, credentialed CORS, CSRF, session regeneration/invalidation, safe JSON profiles, generic login failures, and registration/login rate limits.
- Added customer registration, login, logout, and current-user endpoints. Registration strictly rejects unexpected fields and always creates a non-administrator customer without a staff membership.
- Added branch policy and scoped queries for staff branch listing/context. Managers and administrators can list branch memberships and assign, change, deactivate, or reactivate permitted roles. Staff changes use transactions, row locks, and a same-transaction audit entry.
- Added trusted `sofra:admin-create` and local-only, opt-in `sofra:demo-passwords` commands. The Day 2 seed data and random default passwords remain unchanged.
- Added the `audit_logs` migration and model. Only Day 3 administrative and membership actions are logged; snapshots omit credentials.
- Added React login, registration, account/authorized-branch view, sign-out, loading/error feedback, protected routing, and session expiration handling.
- Added security tests and an isolated MariaDB 10.4 CI job. The database test configuration refuses any MySQL database other than `praktika_p2_test`.

## Verification performed

- Existing `praktika_p2` MariaDB 10.4.32 data was preserved. The audit migration ran as batch 3; after migration it still had 5 users, 3 restaurants, 4 branches, 4 memberships, and 0 audit rows. No development database reset was used.
- SQLite suite: **37 passed, 203 assertions** after the database safety correction.
- Isolated MariaDB suite on `praktika_p2_test`: **37 passed, 203 assertions** after the database safety correction. The base test class validates the connection before any database test trait runs.
- Laravel Pint: passed. Frontend Oxlint: passed with no warnings. TypeScript/Vite production build: passed. GitHub Actions [run 43258074180](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/43258074180): SQLite backend, MariaDB backend, and frontend jobs all passed. The PR checks report the current head's run.
- Browser at `http://127.0.0.1:5173`: a newly registered customer reached the account page, remained signed in after reload, signed out to login, and signed back in. The browser used the real Laravel backend and local MariaDB. A separate automated test confirmed that missing CSRF tokens produce 419 and a matching token allows registration.

The headless Chromium script exited without diagnostics in this Windows environment. The in-app browser completed the interactive flow. A build during parallel PHP/Node checks hit Windows virtual memory pressure; the sequential final build completed successfully.

## Scope and next day

No restaurant CRUD, menu, cart, order, kitchen, WebSocket, tracking, or payment functionality was added. Day 4 can build on the authenticated branch-scoped API and existing database design. Every new branch operation must continue checking its branch on the backend.

[Pull Request #3](https://github.com/XtremeThaqi/praktika-p2-thaqi/pull/3) targets `main` and remains open for review.
