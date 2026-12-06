# Day 10 implementation plan — transactional checkout and order creation

**Branch:** `feat/day-10-order-placement`  
**Base:** `main` at `68f89c9` (Day 8 cart + Day 9 customer profile)  
**Product phase:** Phase 3 — cart totals, order creation, scheduling, capacity and idempotency.

## Goal

Turn the existing one-branch cart from a local review experience into a real, authenticated customer order. The server must revalidate the current branch, opening hours, products, options and persisted prices; create immutable order snapshots; and reserve scheduled pickup capacity in the same database transaction. A repeated submission must never create a second order.

The customer-facing result of this day is a persisted order with initial status `pending`. It is not yet accepted by the restaurant and is not yet in preparation.

## Day 10 scope

### 1. Persistent order schema

Add additive migrations and Eloquent models for:

- `pickup_slots`: branch, UTC start/end, capacity and reserved count; unique `(branch_id, starts_at_utc)`; enforce positive capacity and `0 <= reserved_count <= capacity`.
- `orders`: branch, authenticated customer, optional pickup slot, pickup mode, requested UTC pickup time, nullable confirmed ETA, initial `pending` status, status version, and integer `total_cents`.
- `order_items`: order/product references, immutable product name and pricing snapshots, quantity, unit amount and line total, plus the customer's bounded kitchen note.
- `order_item_options`: item/choice references and immutable option-group name, choice name and signed price-delta snapshots.
- `order_status_history`: append-only status transitions, including the initial `pending` event.
- `payments`: one unpaid pay-on-pickup record per order, with amount in cents; no payment collection or online provider.
- `idempotency_keys`: user, branch, key, normalized request hash, resulting order and expiry; unique `(user_id, key)`.

Use restrictive foreign keys and branch ownership checks. A slot referenced by an order must belong to that same branch. Do not cascade-delete historical orders, items, snapshots or status history. Follow the existing SQLite + MariaDB 10.4 portability conventions.

### 2. Checkout contract

Proposed API surface:

- Public read-only `GET /api/public/branches/{branch}/pickup-slots?date=YYYY-MM-DD` for available scheduled pickup intervals.
- Authenticated `POST /api/orders` to create an order.
- Authenticated `GET /api/orders` and `GET /api/orders/{order}` scoped strictly to the authenticated customer.
- Authenticated `POST /api/orders/{order}/cancel` for the customer's own `pending` order only.

The create request contains a branch ID, pickup mode (`asap` or `scheduled`), a scheduled slot start only for scheduled mode, the last customer-confirmed `expected_total_cents`, and cart lines (`product_id`, distinct `choice_ids`, quantity and bounded note). Accept an `Idempotency-Key` header. Reject unknown fields. Never accept client-supplied product names, option names, prices, line totals, order status, payment status or customer ID.

### 3. Price and availability revalidation

Inside the order transaction:

1. Lock and reload the branch and restaurant; require an active branch, approved restaurant and enabled pickup.
2. Enforce opening-hours rules in the branch's configured IANA timezone. Interpret weekly hours locally, including overnight intervals, then store UTC instants.
3. Reload products, categories, option groups and choices for that branch. Reuse the persisted-price rules in `MenuPrice`; enforce product availability and min/max option selections.
4. Recalculate unit prices and the total in integer cents. Compare the server total with `expected_total_cents`. When it differs, return a clear `409 price_changed` response containing the current safe quote; create no order, idempotency record or capacity reservation. The UI must show the new amount and require an explicit customer reconfirmation before retrying.
5. Snapshot the current product/option names and prices into order-item tables. Later menu edits must not change historical order details.

### 4. Pickup modes and slot capacity

- **ASAP:** allowed only while the branch is currently accepting orders within its published opening hours. It has no customer-requested slot at creation; its ETA remains null until a manager accepts it in the later fulfillment phase.
- **Scheduled:** generate slots from the branch's opening hours, timezone, `slot_interval_minutes` and `advance_booking_days`. Exclude past/out-of-range slots and intervals that do not fit fully within opening hours. Return capacity and remaining places without exposing other customers' reservations.
- Reserve a scheduled slot atomically in the same transaction as order creation. Create or obtain the unique slot row, lock it with `lockForUpdate()`, verify remaining capacity, increment `reserved_count`, and insert the order. Two customers competing for the last place must not both succeed.
- The slot reservation is released atomically when the customer cancels a still-pending scheduled order. Never let `reserved_count` become negative. Manager rejection and post-acceptance cancellation belong to the next fulfillment slice.
- The requested pickup instant and later confirmed `estimated_ready_at_utc` are distinct fields. Display branch-local times, but persist UTC.

### 5. Idempotency and transaction boundary

- Require a bounded idempotency key from the authenticated user.
- Hash a normalized representation of the branch, pickup mode/slot, line product IDs, canonical option IDs, quantities, notes and expected total.
- Same user + same key + same request hash returns the original order without incrementing capacity or inserting snapshots again.
- Same user + same key + different request hash returns `409 idempotency_conflict`.
- The order, line snapshots, option snapshots, initial status history, unpaid payment row, idempotency record and scheduled capacity increment either all commit or all roll back.
- Handle simultaneous retries safely with the unique key and row locks; do not rely on disabled buttons alone.

## Customer UI

- Keep the existing cart review and price-acknowledgment experience.
- Add an authenticated checkout step with ASAP vs scheduled selection. For scheduled mode, fetch available slots for a branch-local date and show only available times.
- On guest submission, route through the existing login flow and return to checkout without losing the cart.
- Submit with a stable idempotency key that survives a network retry/reload until the server returns the order.
- Show field-specific validation, slot-full/slot-expired feedback, price-change reconfirmation, loading and retry states.
- On success, clear the cart only after the server confirms creation and show an order confirmation/detail view with reference, branch, snapshotted lines, total, pickup request (if scheduled) and truthful `pending` status.
- Add a simple customer order list/detail surface so the persisted order remains accessible after refresh.

Use the existing Sofra layout and components. No generic dashboard, fabricated orders, decorative badges or placeholder tracking.

## Acceptance tests

### Backend and database

- Valid ASAP order creates one `pending` order, snapshots line/option names and prices, stores exact integer-cent totals and creates an unpaid payment row.
- Valid scheduled order reserves exactly one place in the selected branch slot.
- Unknown, cross-branch, unavailable, sold-out and invalid-option products cannot be ordered.
- Manipulated client prices are ignored. A changed server total returns `409 price_changed` until the customer reconfirms the new total.
- Closed/suspended/unapproved/pickup-disabled branches reject new orders; closed, past and out-of-window pickup times are unavailable.
- Same idempotency key + same payload returns one existing order. Same key + changed payload returns `409`.
- Competing requests for the final slot place cannot exceed capacity (verify against MariaDB, not only SQLite).
- Canceling the customer's pending scheduled order releases exactly one place; another customer cannot view or cancel that order.
- Updating a menu after checkout does not alter order snapshots.
- An exception at any point leaves no partial order, payment, history, key or capacity update.
- Restart/reload retains orders because the source of truth is the database.

### Frontend

- Customer can review cart, choose ASAP or a scheduled slot, submit, and see a persisted confirmation.
- Guest is required to log in and returns to checkout with cart intact.
- Price change requires explicit reconfirmation; no silent total change.
- Double click, network retry and refresh do not create duplicate orders.
- Slot full/expired, API failure, validation and empty-history states are understandable and recoverable.
- Verify 390px, 768px and 1440px layouts, keyboard focus, accessible labels and no horizontal overflow.

## Explicitly out of scope for Day 10

- Manager accept/reject and estimated-ready-time changes.
- Kitchen stations, per-item preparation status and the `ready` transition.
- WebSockets, live tracking, in-app notifications and reconnect handling.
- Pickup QR/token generation and verification.
- Marking payment as paid, payment gateway integration and refunds.
- Reports, coupons, loyalty and delivery.

These are later phases. Do not fake them in this checkout.

## Safety and workflow

- Create only additive migrations. Do not run `migrate:fresh` or destructive commands against `praktika_p2`.
- Use in-memory SQLite and the isolated local `praktika_p2_test` MariaDB database only for tests. Keep the existing `TestDatabaseSafety` guard intact.
- Run backend tests, Pint, frontend tests, lint, TypeScript and production build. Add focused order/scheduling/idempotency tests in both database suites.
- Use feature branch `feat/day-10-order-placement`; do not commit to `main` or use a `codex/*` branch.
- Finish with `docs/progress/day-10-progress.md`, API contract, updated ER/schema documentation, CI evidence and a PR to `main`. Do not merge automatically.
