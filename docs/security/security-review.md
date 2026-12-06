# Day 17 security review

- Date: 2026-11-27
- Branch: `feat/security`
- Base commit: `8a1fc54f5eda74a9979564632416b0650dacb3be` (`origin/main`, merge of Day 16 reports)
- Scope: mandatory Day 17 security controls from page 10 of the project specification, plus regression coverage. No product features were added.

## Method

1. Read page 10 of `docs/project/Projekti-02.pdf` and extracted the mandatory controls.
2. Traced each control to routes, middleware, controllers, policies, channels, model casts, migrations, services and tests.
3. Ran the existing backend suite before changing code to establish a green baseline.
4. Implemented only the gaps found. Existing authentication, idempotency, pricing, capacity, transaction, handover, branch-authorization and rate-limit behavior was preserved.
5. Added focused regression tests and re-ran the full backend and frontend verification.

The review is a code and test audit. No penetration test, load test or manual browser security review was performed.

## Page 10 control matrix

| Mandatory control | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| Login rate limiting | `auth-login` limiter: 5/minute by normalized email and IP; applied to `POST /api/auth/login` | `AppServiceProvider`, `routes/api.php`, `RateLimitingTest` | Already present |
| Registration abuse limiting | `auth-register` limiter: 10/hour by IP; applied to `POST /api/auth/register` | `AppServiceProvider`, `routes/api.php`, `RateLimitingTest` | Already present |
| Order-creation rate limiting | `order-create` limiter: 10/minute by authenticated user ID and IP; applied to `POST /api/orders` | `AppServiceProvider`, `routes/api.php`, `SecurityHardeningTest` | **Added in Day 17** |
| Pickup-code verification rate limiting | `pickup-verify` limiter: 20/minute by identity and IP; applied to `POST /api/pickup/branches/{branch}/verify` and `POST /api/pickup/branches/{branch}/orders/{order}/handover` | `AppServiceProvider`, `routes/api.php`, `SecurityHardeningTest` | Verify route already present; **handover added in Day 17** |
| Customer data only to staff who need it | Staff projections expose customer name only, not email or other account fields; private channels require persisted membership | `OrderPayload`, `ChannelAuthorizationTest`, `SecurityHardeningTest` | Already present |
| Passwords never stored in plaintext | Laravel `hashed` model cast; password hashes hidden from serialization | `User`, `AuthController`, `ProvisioningTest` | Already present |
| Strict registration/profile input | Unexpected fields rejected; password minimum 12 characters; name trimmed and length-checked; email read-only on profile update | `AuthController`, `AuthRequest` validation, `SecurityTest` | Already present |
| CSRF and session protection | Sanctum stateful middleware, CSRF on writes, session regeneration on login/registration, invalidation on logout | `routes/api.php`, `AuthController`, `SecurityTest` | Already present |
| Branch and role authorization | `BranchPolicy` and `RestaurantPolicy` checks derive permission from persisted active memberships, never from supplied IDs; foreign and inactive access returns 404 | Policies, controllers, `BranchAuthorizationTest`, `SecurityHardeningTest` | Already present |
| Private realtime channels | `orders.{orderId}` requires the owning customer; branch and station channels require the matching active role and station membership | `routes/channels.php`, `ChannelAuthorizationTest`, `SecurityHardeningTest` | Already present |
| Image upload safety | `image` rule, JPEG/PNG/WebP MIME allow-list, 5 MB limit, 6000x6000 dimension limit, server-side `finfo` and `getimagesize` re-check | `MenuManagementController::image`, `MenuManagementTest`, `SecurityHardeningTest` | Already present |
| Idempotent duplicate orders | Required `Idempotency-Key`; per-user key row locked in a transaction; identical retry returns the original order, changed payload returns 409 | `OrderController::store`, `IdempotencyKey`, `OrderPlacementTest`, `SecurityHardeningTest` | Already present |
| Stale-state rejection | Status transitions validate the expected source status/version and reject invalid transitions with 409 | `OrderWorkflow`, order tests | Already present |
| Atomic capacity and order creation | Branch and pickup slot rows locked; slot capacity checked and incremented in the same transaction as order, items, payment and token creation | `OrderController::store`, `PickupSlot`, `MariaDbOrderConcurrencyTest` | Already present |
| Atomic, non-repeatable handover | Order, payment and pickup token locked; ready/paid checks; token marked used in the same transaction; repeat handover rejected | `OrderWorkflow::handover`, `PickupHandoverTest` | Already present |
| Events only after persistence | Broadcasts dispatched after commit; a broadcast failure is logged and does not roll back the completed handover | `OrderStatePublisher`, `PickupHandoverTest` | Already present |
| History keeps author and timestamp | Status history records version, actor and UTC timestamp; audits store actor and safe snapshots | `OrderStatusHistory`, `AuditLog`, `ManagementAudit` | Already present |
| Deactivate instead of deleting history | Branches, restaurants, products and memberships use status/inactive flags; foreign keys restrict deletion | Migrations, models, management controllers | Already present |

## Gaps found and fixed

### 1. Order creation had no route-level rate limit

`POST /api/orders` was authenticated and idempotent but could be called repeatedly without a per-account budget. A logged-in client could create unlimited orders, consuming database capacity and pickup slots.

Fix:

- Added the named `order-create` limiter in `AppServiceProvider`: `Limit::perMinute(10)` keyed by authenticated user ID and IP (IP only when unauthenticated, which the route does not allow).
- Applied `throttle:order-create` to `POST /api/orders`.
- Idempotent retries count toward the budget. This is intentional: the limiter protects request volume, while idempotency still guarantees at most one order per key.

### 2. Handover validated pickup codes without the verification throttle

`POST /api/pickup/branches/{branch}/orders/{order}/handover` accepted a pickup code and validated it inside the atomic workflow, but only the separate `/verify` endpoint had the `pickup-verify` limiter. A staff account could therefore brute-force codes through the handover endpoint.

Fix:

- Applied the existing `pickup-verify` limiter (20/minute by identity and IP) to the handover route. The limiter definition and `/verify` behavior are unchanged.
- The handover transaction still checks readiness, payment and token use, and a throttled request does not consume or modify the token.

## Regression tests

`backend/tests/Feature/SecurityHardeningTest.php` adds 11 tests / 154 assertions:

- order creation succeeds 10 times in a minute and the 11th request returns 429 with no extra order;
- the limiter is scoped by authenticated identity and by IP;
- idempotent retries share the budget and still return the original order until throttled;
- pickup-code verification on `/verify` still returns 429 after 20 attempts;
- handover code attempts return 429 after 20 attempts without consuming the token or changing the order;
- manager, kitchen and pickup endpoints reject other roles and customers with 404;
- foreign-branch staff receive 404 for branch resources;
- deactivated memberships lose API and private-channel access;
- staff projections omit customer email;
- non-image, SVG and invalid uploads are rejected and nothing is stored;
- privileged order fields (`total_cents`, `unit_price_cents`) are rejected.

Each test starts from a flushed cache so limiter counters are deterministic and isolated. Middleware is never disabled.

## Verification results

Backend, from `backend/`:

- `php artisan test` — **193 passed, 2 skipped, 1460 assertions**. The two skips are the pre-existing MariaDB-only concurrency tests.
- `php -l` on `AppServiceProvider.php`, `routes/api.php` and `SecurityHardeningTest.php` — no syntax errors.
- Pint on the three changed PHP files — passes.
- Whole-repository `php vendor/bin/pint --test` still fails only on pre-existing unrelated files (`OrderController.php`, `IdempotencyKey.php`, `OrderItemOption.php`, `PickupSlot.php`, the ordering migration, `MariaDbOrderConcurrencyTest.php`, `OrderPlacementTest.php`, `MariaDbSlotWorker.php`). They were left unchanged to keep this pass focused.

Frontend, from `frontend/`:

- `npm test` — 31 passed.
- `npm run lint` — clean.
- `npm run build` — succeeds; Vite keeps the existing single-chunk size warning.

Repository:

- `git diff --check` — clean.

## Residual risks and limitations

- The limiter uses Laravel's configured cache store. In production, a shared cache (Redis, database or memcached) is required for limits to be enforced across multiple app servers; the array cache is test-only.
- `order-create` keys on user ID and IP. Users behind a shared NAT each keep their own budget because the user ID is part of the key. An attacker with many accounts is limited per account, not globally.
- Handover throttling is per staff identity and IP. A coordinated group of staff accounts could still make more attempts in aggregate; role authorization and branch scoping remain the primary control.
- The frontend does not render a dedicated 429 message; it shows the generic API error. The API response includes `Retry-After`, so a future UI pass can display a countdown.
- MariaDB-specific concurrency tests remain skipped locally because no MySQL/MariaDB service was running. They were not weakened or removed.
- No `.env` file was modified, no real database was touched, and `TestDatabaseSafety` was not changed.

## Files changed

- `backend/app/Providers/AppServiceProvider.php` — `order-create` limiter.
- `backend/routes/api.php` — throttle middleware on order creation and handover.
- `backend/tests/Feature/SecurityHardeningTest.php` — new regression suite.
- `docs/security/security-review.md` — this review.
- `docs/progress/progress.md` — Day 17 progress.
- `docs/security/authentication.md` — rate-limit documentation.
- `README.md` — Day 17 summary and security-review link.
