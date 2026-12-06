# Day 17 progress: security hardening

Day 17 is a security pass over the mandatory controls on page 10 of the project specification. The audit found most controls already implemented and covered. Two genuine gaps were fixed: order creation had no route-level rate limit, and the atomic handover endpoint validated pickup codes without the existing verification throttle. No product features were added.

Base: `8a1fc54` on `origin/main` (Day 16 reports merged). Work is on `feat/security`.

## What was implemented

- Added the named `order-create` limiter in `backend/app/Providers/AppServiceProvider.php`:
  - 10 requests per minute;
  - keyed by authenticated user ID plus client IP;
  - falls back to IP alone only if the request is unauthenticated, which the route does not permit.
- Applied `throttle:order-create` to `POST /api/orders`.
- Applied the existing `pickup-verify` limiter (20/minute by identity and IP) to `POST /api/pickup/branches/{branch}/orders/{order}/handover`.
- Kept the existing `/verify` limiter and all authentication, idempotency, pricing, capacity, transaction, handover, policy and channel behavior unchanged.

Idempotent retries count toward the order budget. This protects request volume; idempotency still guarantees at most one persisted order per key. A throttled handover does not consume the pickup token or change order state.

## Audit result

The remaining page 10 controls were verified in place, including:

- hashed passwords and hidden hash fields;
- strict registration/profile validation and generic login failure messages;
- Sanctum stateful sessions, CSRF, session regeneration and logout invalidation;
- branch/role policies driven by persisted active memberships, with 404 for foreign or inactive access;
- private channel authorization for customers, branch staff and station staff;
- image MIME, size and dimension validation with server-side re-checks;
- required idempotency keys and conflict detection;
- row locks and atomic capacity/order creation;
- stale-state rejection in order transitions;
- atomic, non-repeatable handover with payment and token locks;
- post-commit broadcast dispatch that does not roll back persistence;
- status history authors/timestamps and safe audit snapshots;
- deactivation rather than deletion for historical records.

The full matrix is in [security-review.md](../security/security-review.md).

## Tests

New `backend/tests/Feature/SecurityHardeningTest.php` — 11 tests, 154 assertions:

- order creation allows 10 requests per minute and returns 429 on the 11th;
- limiter isolation by user identity and by IP;
- idempotent retries stay within budget and return the original order;
- pickup-code `/verify` remains limited at 20/minute;
- handover code attempts are limited at 20/minute without consuming the token;
- cross-role and customer access to staff endpoints returns 404;
- foreign-branch staff access returns 404;
- inactive memberships lose API and channel access;
- staff projections omit customer email;
- invalid/SVG/non-image uploads are rejected with nothing stored;
- privileged order fields are rejected.

Limiter state is flushed in `setUp()` for deterministic isolation. Middleware is not disabled.

## Verification results

From `backend/`:

- `php artisan test` — **193 passed, 2 skipped, 1460 assertions**. Skips are the pre-existing MariaDB-only concurrency tests.
- `php -l` on changed PHP files — no syntax errors.
- Pint on changed files — passes.
- Whole-repository `php vendor/bin/pint --test` still reports only the same pre-existing unrelated style debt; those files were not reformatted.

From `frontend/`:

- `npm test` — 31 passed.
- `npm run lint` — clean.
- `npm run build` — succeeds with the existing chunk-size warning.

Repository:

- `git diff --check` — clean.

## Database safety

- Tests use the isolated in-memory SQLite configuration in `phpunit.xml`.
- `TestDatabaseSafety` was not modified or weakened.
- No `.env` file was changed.
- No migration, `migrate:fresh` or destructive command was run against `praktika_p2`.
- The work adds no schema changes.

## Known limitations

- Limits rely on the configured cache store; multiple production app servers need a shared cache for consistent enforcement.
- Order limits are per account, not global, so many accounts can still create aggregate volume.
- Handover limits are per staff identity and IP; role and branch checks remain the primary control.
- The frontend shows the generic API error for 429 rather than a dedicated retry message.
- MariaDB concurrency tests were not executed locally because the database service was not running.
