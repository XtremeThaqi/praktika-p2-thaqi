# Authentication and branch authorization

## Session architecture

Sofra's first-party React app uses Laravel Sanctum's stateful API middleware with Laravel's `web` session guard. The browser calls `GET /sanctum/csrf-cookie`, then sends the readable `XSRF-TOKEN` cookie value in `X-XSRF-TOKEN` on writes. All frontend API calls use `credentials: include`. Laravel's session cookie is HttpOnly; the frontend stores no authentication token in localStorage or sessionStorage. The frontend and API use `127.0.0.1` on ports 5173 and 8000, respectively. Cookie and CORS origins must match the deployed hosts exactly.

The API returns JSON for `/api/*`. Validation failures are 422, unauthenticated access 401, customer access to the staff branch list 403, and unauthorized branch IDs 404 to avoid disclosing branch existence. Login failures use one generic 401 message. Named rate limiters protect login (five attempts per minute per normalized email and IP), registration (ten attempts per hour per IP), order creation (ten requests per minute per authenticated user ID and IP), and pickup-code verification (twenty attempts per minute per identity and IP on both `/verify` and handover). Throttled responses are 429 and include `Retry-After`. Laravel regenerates the session on successful login/registration and invalidates it on logout. A 401 from a protected frontend request clears the local profile state.

## API contract

| Method and path | Access | Request | Response |
| --- | --- | --- | --- |
| `POST /api/auth/register` | Visitor with stateful session and CSRF | `name`, `email`, `password`, `password_confirmation` | 201, safe profile |
| `POST /api/auth/login` | Visitor with stateful session and CSRF | `email`, `password` | 200, safe profile |
| `POST /api/auth/logout` | Authenticated with CSRF | None | 204 |
| `GET /api/auth/me` | Authenticated | None | 200, safe profile |
| `PATCH /api/auth/profile` | Authenticated with CSRF | `name` | 200, updated safe profile |
| `GET /api/staff/branches` | Active staff or administrator | None | Authorized branch list with role |
| `GET /api/staff/branches/{branch}/context` | Active membership in branch or administrator | None | Minimal branch identity and current role |
| `GET /api/staff/branches/{branch}/memberships` | Branch manager or administrator | None | Branch membership list |
| `POST /api/staff/branches/{branch}/memberships` | Branch manager or administrator | `user_id` or `email` (exactly one), `role`, optional `station_id` for kitchen | 201, assignment; reactivates an existing row. Rate limited to 20 a minute per user |
| `PATCH /api/staff/branches/{branch}/memberships/{membership}` | Branch manager or administrator | `role` and/or `is_active` | 200, updated membership |

Public registration rejects **any** unexpected field, including `is_platform_admin`, `role`, `branch_id`, or `staff_memberships`; nothing is partially created. Email is trimmed and lowercased for both registration and login. Passwords must be at least 12 characters and are hashed by Laravel's `hashed` model cast. The safe profile contains ID, name, email, administrator flag, and active staff memberships with branch and restaurant names. Password hashes, tokens, and unrelated users are absent.

Authenticated users can update their own display name with `PATCH /api/auth/profile` after obtaining the Sanctum CSRF cookie. The strict request accepts only `name`; surrounding whitespace is trimmed, and the resulting value must be 2–160 characters and non-empty. Email is read-only because changing it requires a future verification workflow. The endpoint derives identity from the authenticated session and cannot update a supplied user ID, administrator flag, role, membership, branch assignment or other authorization field. It returns the same `data` profile shape as login and `/api/auth/me`, including unchanged active memberships.

## Roles and permissions

- Visitor: no user row or protected API access.
- Customer: registered account with no active staff membership; can access own profile only.
- Manager: active `manager` membership in a specific branch; can view its context and memberships, assign kitchen/pickup staff, change those roles, or deactivate/reactivate those memberships. Cannot edit their own membership, another manager, an administrator, another branch, or grant a manager/admin role.
- Kitchen: active `kitchen` membership; can view only that branch's minimal staff context.
- Pickup: active `pickup` membership; same limited context permission for that branch.
- Adding by email: an unknown address, an administrator's address, the manager's own address and an existing manager all get the same `422` on `email` ("This person could not be added…"), so the form never tells a manager whether an address is registered or privileged. The manager's screen is `/manage/branches/{id}/staff`.
- Platform administrator: `users.is_platform_admin=true`; can view all branches and provision/change manager memberships. There is no public administrator creation API.

A user can have different roles in different branches. Inactive memberships grant nothing. `BranchPolicy` checks the branch from route model binding; `BranchAccess` scopes lists and profile context. Staff writes recheck the actor and target inside a transaction with row locks, preserve the unique `(user_id, branch_id)` row, and write an audit entry in the same transaction. Audit snapshots contain only user ID, role, and active state. CLI administrator provisioning writes an audit entry with a null actor. No API endpoint deletes audit records.

## Local setup and trusted provisioning

Use the environment examples from the repository. Set `FRONTEND_ORIGINS=http://127.0.0.1:5173` and `SANCTUM_STATEFUL_DOMAINS=127.0.0.1:5173`; the examples also include `localhost` for switching both hosts together. Keep `SESSION_DRIVER=file` and `SESSION_COOKIE=sofra_session` for the local setup. After configuring `backend/.env`, run `php artisan migrate` against the existing `praktika_p2` database, then start Laravel and Vite as in the README.

From `backend/`, run `php artisan sofra:admin-create` to create the first administrator. The command prompts for email/name and hides password input. Existing accounts are refused unless `--promote-existing` is passed and confirmed; promotion preserves their current password. For the full local demonstration dataset, run `php artisan sofra:demo-seed` (local-only), then `php artisan sofra:demo-passwords` to deliberately set a local-only password for all five demo accounts. The reset requires confirmation, never runs automatically, and does not affect roles. Do not reuse production passwords. There is no hardcoded credential in seed data or commands.

For production HTTPS, use exact HTTPS frontend/backend origins, set `APP_DEBUG=false`, `APP_ENV=production`, `SESSION_SECURE_COOKIE=true`, and configure `SESSION_DOMAIN` only if needed for the chosen hostnames. Deploy the backend and frontend so cookies can be shared safely under the browser's site rules; test CORS and CSRF after deployment. Use HTTPS throughout.

## Suspended accounts

A platform administrator can suspend any account except their own and other administrators' at `/admin/users` (`POST /api/admin/users/{user}/suspend`, with a reason of 8–500 characters). The `users.suspended_at` column (additive, nullable) records it. The `active` middleware runs after `auth:sanctum` on every authenticated route and on `broadcasting/auth`: a suspended account's open session is logged out and invalidated on its next request, which returns 401 with `code: account_suspended`. Signing in to a suspended account returns 403 with the same code, and only after the password has been checked, so a wrong password still returns the usual 401 and suspension is not revealed to someone who does not know the password. Orders, branch roles and history are kept; reactivating restores sign-in. Both actions are audited as `user_suspended` (with the reason) and `user_reactivated`.

## Day 4 management permissions

Platform administrators alone create restaurants, edit their profiles, approve/reject/suspend/reactivate them, create branches, and change branch status. An active branch manager may edit only their assigned branch's profile, opening hours, and pickup settings. A manager of one branch has no restaurant-wide authority. Kitchen and pickup staff keep their Day 3 context permissions but cannot edit management settings. Inactive memberships grant no access. Resource authorization is checked server-side and manager writes recheck membership inside the database transaction; a supplied ID never proves permission. Management endpoints and lifecycle rules are documented in [restaurant-management.md](../api/restaurant-management.md).

## Day 6 menu permissions

`/api/manage/branches/{branch}/menu/*` requires the same Sanctum session and `BranchPolicy::manage` decision as branch settings. A platform administrator or an active manager of the exact branch can list and edit its categories, products, stations, option groups, choices and assignments, and can manage product images. Kitchen, pickup and customer roles have no private menu-management access. Nested IDs are resolved from persisted branch/group ownership; cross-branch access returns 404. Writes recheck the actor's membership inside a transaction and record safe audits. See [menu-management.md](../api/menu-management.md) for the contract.

## Day 17 rate limits and security hardening

`POST /api/orders` requires an authenticated Sanctum session, a valid `Idempotency-Key`, and the `order-create` limiter: ten requests per minute per authenticated user ID and IP. Identical retries with the same key return the original order until the budget is exhausted; changed payloads still return `409`. The limiter protects request volume, while idempotency guarantees at most one persisted order per key.

Pickup-code checks share the `pickup-verify` limiter at twenty attempts per minute per identity and IP on both `POST /api/pickup/branches/{branch}/verify` and `POST /api/pickup/branches/{branch}/orders/{order}/handover`. A throttled handover does not consume the token, record payment or change order state. Limits use Laravel's configured cache store, so deployments with multiple app servers must use a shared cache. The page 10 control matrix and residual risks are in [security-review.md](security-review.md).

## Verification

`php artisan test` runs the SQLite security suite. `php vendor/bin/phpunit -c phpunit.mariadb.xml` runs it against **only** the separate `praktika_p2_test` database. The test guard runs during application creation and immediately before database test traits. It allows in-memory SQLite or a local MySQL/MariaDB connection named `praktika_p2_test`; it rejects `DB_URL`, split read/write settings, remote hosts, and other database names before migrations or refreshes can run. The test database can be reset by `RefreshDatabase`; never point it at `praktika_p2`. Tests cover the guard's failure path, CSRF, direct ID manipulation, cross-branch access, no mutations on denied writes, rate limiting, safe profiles, administrator CLI provisioning, and audit records. CI has separate SQLite and MariaDB 10.4 jobs.
