# Day 18 progress: acceptance-test coverage

## Preflight and base

- Repository root: `C:\Users\ET\Documents\praktika-p2-thaqi`.
- Working tree was clean on `feat/security` before any change.
- Fetched `origin`; local `main` fast-forwarded to `origin/main`.
- `origin/feat/security` is an ancestor of `origin/main`.
- PR #21 is merged; `origin/main` tip is `24c757f` (`Merge pull request #21 from XtremeThaqi/feat/security`).
- `feat/testing` did not exist locally or remotely and was created from `24c757f`.
- All work below is on `feat/testing`; nothing was committed, pushed or merged.

## Coverage inventory

The full T01-T18 mapping, expected outcome, test environment, status and evidence is in [`docs/testing/acceptance-test-matrix.md`](../testing/acceptance-test-matrix.md).

Summary of the audit:

| Area | Existing coverage found | Day 18 action |
| --- | --- | --- |
| T01 public search/pagination | Basic discovery test covered city/restaurant search, eligibility and some pagination/validation. | Added dedicated restaurant-name, branch-name, city, eligibility, deterministic pagination, boundary and validation coverage. |
| T02-T05 order validation, pricing and idempotency | Covered by `CartQuoteTest`, `OrderPlacementTest`, `PickupHandoverTest` and `SecurityHardeningTest`. | Reused; no duplicate tests added. |
| T06 last-slot concurrency | Covered by the MariaDB worker test. | Reused; still passed. |
| T07-T09 realtime, deadline and countdown | Covered by `OrderBroadcastingTest`, `OrderManagementTest` and frontend order-workflow tests. | Reused; live 5-second demonstration remains manual. |
| T10 reconnect recovery | Latest-request guard, unmount guard and subscription hub existed; reconnect transition and stale-event behavior were not directly tested. | Added pure helpers, used them in the four realtime pages and added deterministic Node tests. |
| T11-T12 authorization and competing status changes | Covered by channel/security tests and the MariaDB acceptance test. | Reused; still passed. |
| T13 duplicate QR handover | Sequential repeat coverage existed; simultaneous handover was not proven. | Added a two-worker MariaDB test and worker. |
| T14-T16 incomplete items, cancellation and snapshots | Covered by kitchen, manager, placement and report tests. | Reused; no duplicate tests added. |
| T17 persistence after fresh read | Order detail snapshots/payment were covered; confirmed deadline, history, deadline history and completion metadata were not read back together. | Added a fresh API/model read test. |
| T18 unpaid handover | Covered by `PickupHandoverTest` and frontend pickup tests. | Reused; still passed. |

## New and modified tests

### T01 - public menu search and pagination

Modified `backend/tests/Feature/PublicMenuTest.php`:

- `test_public_discovery_search_matches_restaurant_branch_and_city_for_eligible_branches_only`
  - searches by restaurant name (`Sofra`, `Pizza`);
  - searches by branch name (`Stacioni`, `Arberia`);
  - searches by city (`Ferizaj`, `Lipjan`);
  - proves suspended, pending and no-available-product branches are excluded;
  - proves results are ordered by restaurant name, branch name and id.
- `test_public_discovery_pagination_is_deterministic_and_validates_bounds`
  - checks `current_page`, `last_page` and `total` across three pages;
  - checks deterministic ordering with duplicate branch names across restaurants;
  - checks a page beyond `last_page` returns empty data with accurate metadata;
  - rejects `page=0`, `page=-1`, `page=abc`, `per_page=0`, `per_page=25`, `per_page=abc` and an array search value.

No production search behavior was changed. The existing controller already supported the required behavior; the new tests demonstrate it.

### T10 - reconnect and authoritative state recovery

Modified `frontend/src/lib/realtime-state.ts`:

- `didReconnect(previous, next)` - only a real non-connected to connected transition triggers a refresh; the initial state does not.
- `isStaleOrderEvent(currentVersion, eventVersion)` - only a strictly older version is stale. An equal version is not stale because deadline and item changes keep the current `status_version` and must still refresh.

Modified the four realtime pages to use `didReconnect` instead of duplicating the transition expression:

- `frontend/src/pages/OrderTrackingPage.tsx`
- `frontend/src/pages/ManagerOrdersPage.tsx`
- `frontend/src/pages/KitchenOrdersPage.tsx`
- `frontend/src/pages/PickupOrdersPage.tsx`

`OrderTrackingPage` ignores only events older than the highest version already observed; same-version events still trigger an authoritative reload, and the latest-request guard prevents an older response from overwriting newer state.

Modified `frontend/tests/realtime-state.test.mjs` with:

- `reconnect refreshes authoritative state only on a transition to connected`;
- `only an older status version is stale; same-version changes still refresh`;
- `a reconnect refresh cannot be overwritten by an older response`;
- `the same listener subscribed twice receives one event and one stop`;
- the existing latest-request, unmount and shared-channel tests remain.

No React DOM testing dependency was added.

### T13 - concurrent duplicate handover

Added `backend/tests/Support/MariaDbPickupHandoverWorker.php`:

- refuses to run unless `DB_DATABASE=praktika_p2_test` and the host is local;
- boots an independent Laravel application and database connection;
- optionally locks the order row and signals readiness so the second worker starts while the first holds the lock;
- calls `OrderWorkflow::handover` and records `completed` or `conflict`.

Modified `backend/tests/Feature/MariaDbOrderConcurrencyTest.php`:

- `test_two_concurrent_handovers_with_the_same_token_complete_once`
  - creates a ready, paid, fully prepared and packaged order;
  - issues one valid pickup token;
  - starts two independent PHP workers with the same token and different pickup actors;
  - waits until the first worker holds the order row lock before starting the second, and fails if the lock marker never appears;
  - asserts one `completed` and one `conflict`;
  - asserts the order ends `completed` with version 5;
  - asserts the token is consumed once by the winning actor;
  - asserts exactly one completed status-history entry and no duplicate completion;
  - asserts the order and the completed history row name the winning actor, with a completion timestamp;
  - closes both workers and removes temporary files even when an assertion fails.

The existing handover transaction and row locks were not weakened or modified.

### T17 - persistence after a fresh API read

Modified `backend/tests/Feature/PickupHandoverTest.php`:

- `test_fresh_api_and_model_reads_return_persisted_status_deadline_snapshots_and_completion`
  - accepts an order, changes the confirmed deadline with a reason, prepares it and completes handover;
  - performs a fresh customer API read and checks status, `status_version`, confirmed deadline, payment status, product name/price snapshots, status history and deadline history;
  - performs a fresh manager API read and checks the same persisted history with actor identities;
  - performs a fresh model read and checks completion actor, completion timestamp, token consumption and one completed history row;
  - uses the pickup projection on the fresh model to check `completed_by` and `completed_at_utc`.

Boundary: this is an in-process PHPUnit API request plus fresh database/model reads. It does **not** simulate a real web-server or Reverb restart. The physical restart check remains in the manual demonstration.

## Actual test results

Run from `backend/`:

```text
php artisan test --compact
Tests:    3 skipped, 196 passed (1566 assertions)
Duration: 58.99s
```

The three skips are the MariaDB-only concurrency tests when the default in-memory SQLite configuration is active.

Baseline before Day 18 changes was `2 skipped, 193 passed (1460 assertions)`; the new SQLite-visible tests add 3 passing tests (the fourth new test is MariaDB-only).

Run from `frontend/`:

```text
npm test
# tests 35
# pass 35
# fail 0
```

Run from `backend/`:

```text
php vendor/bin/pint --test
# fail: 8 files
```

Pint failures are pre-existing in unrelated or already-flagged files:

- `app/Http/Controllers/Api/OrderController.php`
- `app/Models/IdempotencyKey.php`
- `app/Models/OrderItemOption.php`
- `app/Models/PickupSlot.php`
- `database/migrations/2026_11_18_000001_create_ordering_tables.php`
- `tests/Feature/MariaDbOrderConcurrencyTest.php` (already listed as pre-existing in the Day 16 report)
- `tests/Feature/OrderPlacementTest.php`
- `tests/Support/MariaDbSlotWorker.php`

The new/changed non-MariaDB PHP test files pass Pint individually:

```text
php vendor/bin/pint --test tests/Feature/PublicMenuTest.php tests/Feature/PickupHandoverTest.php tests/Support/MariaDbPickupHandoverWorker.php
{"tool":"pint","result":"passed"}
```

`MariaDbOrderConcurrencyTest.php` was not reformatted wholesale because it was already failing Pint before Day 18; the added test follows the existing file style.

PHP syntax checks:

```text
php -l tests/Feature/PublicMenuTest.php          # No syntax errors
php -l tests/Feature/PickupHandoverTest.php      # No syntax errors
php -l tests/Feature/MariaDbOrderConcurrencyTest.php # No syntax errors
php -l tests/Support/MariaDbPickupHandoverWorker.php # No syntax errors
```

Frontend:

```text
npm run lint   # clean
npm run build  # succeeds; existing Vite chunk-size warning only
```

## MariaDB concurrency results

The local XAMPP MariaDB service was started (MariaDB 10.4.32). The configuration was inspected first:

- `backend/phpunit.mariadb.xml` sets `DB_CONNECTION=mysql` and `DB_DATABASE=praktika_p2_test`.
- The database safety guard accepts only local `praktika_p2_test` or in-memory SQLite.
- No `.env` file was changed.
- The real `praktika_p2` database was not used.

Command:

```text
php vendor/bin/phpunit -c phpunit.mariadb.xml --filter=MariaDbOrderConcurrencyTest
```

Result:

```text
PHPUnit 11.5.57
... 3 / 3 (100%)
OK (3 tests, 33 assertions)
```

This includes the existing last-slot and competing-acceptance tests plus the new simultaneous duplicate-handover test. Each concurrency test uses independent worker processes and independent MariaDB connections.

## Remaining manual checks

1. T07: three-device observation that a kitchen start reaches the customer within 5 seconds.
2. T10: real browser offline/online transition and visual confirmation that the authoritative state reloads without moving backwards.
3. T17: physical API and Reverb restart followed by a customer page refresh.
4. Final three-device demonstration and screenshots; not performed in this task.

No browser or three-device demonstration is claimed.

## Files changed

Backend:

- `backend/tests/Feature/PublicMenuTest.php`
- `backend/tests/Feature/PickupHandoverTest.php`
- `backend/tests/Feature/MariaDbOrderConcurrencyTest.php`
- `backend/tests/Support/MariaDbPickupHandoverWorker.php` (new)

Frontend:

- `frontend/src/lib/realtime-state.ts`
- `frontend/src/pages/OrderTrackingPage.tsx`
- `frontend/src/pages/ManagerOrdersPage.tsx`
- `frontend/src/pages/KitchenOrdersPage.tsx`
- `frontend/src/pages/PickupOrdersPage.tsx`
- `frontend/tests/realtime-state.test.mjs`

Documentation:

- `docs/testing/acceptance-test-matrix.md` (new)
- `docs/progress/day-18-progress.md` (new)
- `README.md` (links to the matrix and this report)

## Safety boundaries

- `backend/tests/Support/TestDatabaseSafety.php` was not modified.
- Tests used only in-memory SQLite or the isolated local `praktika_p2_test` MariaDB database.
- No `migrate:fresh` was run against `praktika_p2`.
- No `.env` file or secret was changed.
- No middleware, authorization or concurrency lock was disabled.
- No product feature or unrelated workflow was rewritten.
