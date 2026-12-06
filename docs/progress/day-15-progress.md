# Day 15 progress: QR pickup, payment and atomic handover

Day 15 completes the Phase 5 pickup loop: the customer receives a private one-time pickup credential, authorized pickup staff verify it, record payment at pickup, and complete the handover exactly once. The completion event is broadcast through the existing post-commit realtime path.

## Schema

A new migration, `2026_11_25_000001_add_pickup_handover.php`, adds:

- `pickup_tokens`: one row per order (`order_id` unique), a unique SHA-256 `token_hash`, encrypted `token_ciphertext` for owner retrieval, nullable `used_at_utc`, nullable `used_by`, timestamps and a `used_at_utc` index.
- `orders.completed_at_utc`, `orders.completed_by`, and a branch/status/completion index.
- `payments.paid_at_utc`, `payments.recorded_by`, and a status/paid-at index.

No existing order, payment, status-history or notification row is rewritten. The migration is additive and has a working `down()`.

## Pickup token design

- Generated with `random_bytes` inside the order-creation transaction.
- 24 characters from `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (no `I`, `L`, `O` or `U`), so it is distinct from the public order ID and easier to read aloud.
- Unique hash enforced by the database; generation retries on collision.
- The plaintext is never stored in clear text and is never logged or broadcast. Only the encrypted copy is kept so the owning customer can retrieve it after refresh/restart.
- Manual entry tolerates spaces, dashes, lowercase letters and maps `O`/`I`/`L` to `0`/`1`/`1`; the server remains authoritative.
- Verification is read-only. The token is consumed only by the atomic handover, and it stays inactive after completion.

## Backend workflow

- `PickupTokenService` issues, normalizes, hashes, matches and reveals tokens.
- `OrderController::store` issues the token in the same transaction as the order, payment and idempotency key, so an idempotent retry returns the same token.
- `OrderWorkflow::recordPayment` locks the order and payment, requires `ready`, records `paid`/`paid_at_utc`/`recorded_by`, and is idempotent for repeated requests.
- `OrderWorkflow::handover` runs one transaction with row locks, requires `ready`, all items completed, packaging confirmed, a matching unused token and a paid payment, then marks the token used, stores completion metadata and transitions to `completed` exactly once.
- `BranchPolicy::handlePickup` allows active pickup memberships (and platform administrators). Managers, kitchen staff, customers and foreign-branch pickup staff receive `404`.
- `PickupOrderController` exposes the queue, verification, payment and handover endpoints. Verification is rate limited to 20/minute per user/IP.
- `OrderPayload::pickup` returns a handover-focused projection without customer contact details, staff histories or station assignments.
- `routes/channels.php` now lets pickup staff subscribe to the branch-orders channel, so their queue refreshes live; managers remain allowed and other roles remain denied.
- The existing `OrderStatePublisher` publishes `changeType: completed` only after commit. A broadcast failure is logged and cannot roll back the handover.

## API endpoints

- `GET /api/orders/{order}/pickup-code` — owner-only code/QR data.
- `GET /api/pickup/branches/{branch}/orders` — ready pickup queue.
- `POST /api/pickup/branches/{branch}/verify` — read-only code verification.
- `POST /api/pickup/branches/{branch}/orders/{order}/payment` — record payment at pickup.
- `POST /api/pickup/branches/{branch}/orders/{order}/handover` — atomic completion.

The full contract, status codes and error codes are in [pickup-handover.md](../api/pickup-handover.md).

## Frontend

- Added `qrcode.react` (React 19 compatible) for a real QR rendered from the token; no fake scanner or placeholder image.
- The customer tracking page now has an owner-only pickup-code panel with QR, formatted manual code, loading/error/unavailable/used states. It remounts when the order status version changes so a completed order cannot keep showing an active code.
- Added `/pickup/branches/{branchId}`: branch-scoped queue, manual code entry with near-field validation and server errors, verified order summary, payment recording, handover confirmation, live branch refresh and reconnect reload.
- The account page links pickup memberships to the pickup station.
- Controls use the established Sofra palette, labels, visible focus rings, touch-sized targets and text status (not color alone). Double-submit is disabled while a request is in flight.

## Tests

Backend `PickupHandoverTest` (20 tests, 278 assertions) covers:

- unique, secure, non-PII tokens distinct from the order ID;
- idempotent retry returning the same order/token;
- owner-only retrieval, unauthenticated denial and foreign-customer denial;
- valid verification without consuming the token, changing payment or completing the order;
- foreign-branch, invalid and used codes rejected safely;
- payment recording with actor/timestamp, no status/history change, repeated request without duplicates, and non-ready rejection;
- unauthorized roles and foreign-branch staff denied;
- unpaid handover blocked, ready/paid handover completed once with token consumption and one completion history row;
- non-ready, wrong-code, incomplete-item and unconfirmed-packaging handovers blocked;
- repeated handover without duplicate history/events;
- completion event dispatched only after commit;
- broadcast failure not rolling back the committed handover;
- branch-scoped ready-only queue.

`ChannelAuthorizationTest` was updated to assert that pickup staff (but not kitchen/customer/foreign staff) may join the branch-orders channel.

Frontend `pickup.test.mjs` adds 8 tests for code normalization, alphabet validation, grouping, payment/handover gating and user-facing code messages.

## Verification

Run from `backend/`:

- `php artisan test --compact` — **173 passed, 2 skipped, 1240 assertions**. The two skipped tests are the existing MariaDB-only concurrency tests, which require `DB_CONNECTION=mysql` and a running test server.
- `php -l` on every changed PHP file — no syntax errors.
- Pint on the new test file and changed files. `OrderController.php` retains its pre-existing compact style: running Pint on it would reformat 185 unrelated lines, so only the functional edits were kept there. All newly authored files are Pint-clean.

Run from `frontend/`:

- `npm test` — **24 passed, 0 failed**.
- `npm run lint` — clean.
- `npm run build` — succeeds. Vite reports the existing bundle-size warning for the single main chunk; no build error.

Repository:

- `git diff --check` — clean (only a CRLF informational warning for `OrderTrackingPage.tsx`).

## Limitations and follow-ups

- Row locks are exercised by the MariaDB test configuration; the default SQLite test run proves the single-completion logic but not lock contention.
- No online payment gateway, refunds, delivery, GPS or courier features were added.
- Browser-based manual verification on three devices remains for the final demonstration unless separately recorded.
- The QR library is used only to render the customer credential; staff manual entry is the required fallback and no camera scanner was invented.
