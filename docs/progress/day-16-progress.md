# Day 16 progress: branch reports and analytics

Day 16 adds a manager-only reports page and API for one restaurant branch and an inclusive calendar range. All metrics come from persisted orders, payments, order items and status history; no analytics table, demo figures or fabricated chart data was added.

## What was implemented

- `GET /api/manage/branches/{branch}/reports?from=YYYY-MM-DD&to=YYYY-MM-DD`.
- Manager-only authorization through a new `BranchPolicy::viewReports` method. Active managers at the requested branch and platform administrators may access it; kitchen, pickup, customer and foreign-branch users receive `404`.
- Branch-timezone date handling. Calendar dates are resolved in `branches.timezone`, converted to UTC, and queried with an exclusive next-day upper bound so the end date is inclusive.
- Database aggregation for every metric:
  - order count plus separate cancelled and rejected counts;
  - collected revenue from paid `payments.amount_cents` with `paid_at_utc` in the period;
  - top five products from `SUM(order_items.quantity)` grouped by `product_name_snapshot`;
  - average preparation seconds from `orders.preparation_started_at_utc` to the first ready transition in `order_status_history`;
  - late-ready orders counted once from the first ready transition compared with `orders.estimated_ready_at_utc`.
- Two reporting indexes in an additive migration: `orders(branch_id, created_at)` and `order_status_history(order_id, to_status, changed_at_utc)`.
- Manager page at `/manage/branches/:branchId/reports` with a branch heading, start/end date filters, apply and refresh controls, four summary cards, a top-five product ranking, separate cancelled/rejected totals, and loading, error, empty, refreshing and success states.
- Reports links from the branch management page, the manager orders page and the reports page navigation.
- Shared euro formatting now lives in `frontend/src/lib/money.ts` and is re-exported from `frontend/src/lib/public-menu.ts`, so existing imports are unchanged while the reports logic can reuse the same exact-cents formatter in tests.

## Metric time basis

| Metric | Basis |
| --- | --- |
| Orders, cancelled, rejected | `orders.created_at` inside the selected branch-timezone range |
| Collected revenue | `payments.paid_at_utc` inside the range; only `paid` payments; orders whose final status is cancelled/rejected excluded |
| Top products | Orders placed in the range; cancelled/rejected excluded; historical `product_name_snapshot` |
| Average preparation | Orders placed in the range; `preparation_started_at_utc` to first `ready` status-history row; cancelled/rejected excluded |
| Late ready | Orders placed in the range; first `ready` transition after `estimated_ready_at_utc`; counted once; cancelled/rejected excluded |

An order placed before the period but paid inside it contributes to revenue. An order placed inside the period but paid later does not. This is documented in the API contract.

## Files changed

Backend:

- `backend/app/Http/Controllers/Api/BranchReportController.php` (new)
- `backend/app/Support/BranchReport.php` (new)
- `backend/app/Policies/BranchPolicy.php`
- `backend/routes/api.php`
- `backend/database/migrations/2026_11_26_000001_add_branch_reporting_indexes.php` (new)
- `backend/tests/Feature/BranchReportsTest.php` (new)

Frontend:

- `frontend/src/lib/reports.ts` (new)
- `frontend/src/pages/BranchReportsPage.tsx` (new)
- `frontend/tests/reports.test.mjs` (new)
- `frontend/src/App.tsx`
- `frontend/src/lib/management.ts`
- `frontend/src/pages/BranchManagementPage.tsx`
- `frontend/src/pages/ManagerOrdersPage.tsx`
- `frontend/src/lib/money.ts`
- `frontend/src/lib/public-menu.ts`

Documentation:

- `docs/api/branch-reports.md` (new)
- `docs/progress/day-16-progress.md` (new)
- `README.md`

## Tests

Backend `BranchReportsTest` has 9 tests covering:

- manager and platform-administrator access;
- unauthenticated, kitchen, pickup, customer and foreign-manager denial;
- branch scoping and branch-timezone inclusive boundaries;
- paid revenue from payment amounts, excluding unpaid and closed orders;
- separate cancelled/rejected counts and exclusion from revenue and products;
- historical product snapshots, quantity ranking and the five-item limit;
- preparation average from start and first ready transition, with duplicate ready rows counted once;
- invalid/reversed ranges;
- empty periods returning zeros, `null` average and an empty product list.

Frontend `reports.test.mjs` has 7 tests covering strict date validation, reversed-range prevention, branch-timezone default dates and day shifts, duration formatting, summary metric rendering with exact euro cents, top-five ranking shares, and loading/error/empty/ready state selection.

## Verification results

Run from `backend/`:

- `php artisan test --compact` — **182 passed, 2 skipped, 1306 assertions**. The two skips are the pre-existing MariaDB-only concurrency tests.
- `php -l` on every changed PHP file — no syntax errors.
- Pint on every Day 16 PHP file — passes.
- `php vendor/bin/phpunit -c phpunit.mariadb.xml --filter BranchReportsTest` — the configuration was audited first and resolves to the isolated `praktika_p2_test` database, so `TestDatabaseSafety` accepted it. The run then failed before executing any test because no MySQL/MariaDB server is listening on `127.0.0.1:3306` (`SQLSTATE[HY000] [2002] Connection refused`). No test ran and no data was touched.
- `php vendor/bin/pint --test` for the whole repository — still fails on pre-existing, unrelated files: `OrderController.php`, `IdempotencyKey.php`, `OrderItemOption.php`, `PickupSlot.php`, `2026_11_18_000001_create_ordering_tables.php`, `MariaDbOrderConcurrencyTest.php`, `OrderPlacementTest.php` and `MariaDbSlotWorker.php`. These were not reformatted to avoid unrelated changes. The initial run also flagged `BranchReport.php`; it was fixed and now passes.

Run from `frontend/`:

- `npm test` — **31 passed, 0 failed**.
- `npm run lint` — clean.
- `npm run build` — succeeds. Vite retains the existing single-chunk size warning; no build error.

Repository:

- `git diff --check` — clean (exit code 0); new untracked files were also checked for trailing whitespace.

## Database safety

- Tests continued to use the isolated in-memory SQLite configuration from `phpunit.xml`.
- `TestDatabaseSafety` and its application bootstrap checks were not modified or weakened.
- No `.env` file was changed.
- No `migrate:fresh` was run against `praktika_p2`; no destructive command was run against the real database.
- The new migration is additive and has a working `down()`.

## Known limitations

- The reports page has not been manually exercised in a browser. Verification is automated plus TypeScript production build; no browser screenshot or multi-device check is claimed.
- Frontend tests use the repository's existing pure-logic Node test pattern. There is no DOM/React testing library in the project, so the tests cover the report domain, date handling, metric view model, ranking and page-state selection rather than mounting the page.
- Average preparation and late-ready metrics use orders placed in the selected period. Their ready transitions may occur after the period ends; this basis is documented.
- Revenue with `payments.status = paid` but a null `paid_at_utc` is excluded, because there is no reliable received-time basis. The normal pickup payment flow always records `paid_at_utc`.
- The MariaDB-specific reporting SQL path (`TIMESTAMPDIFF`) is still unverified at runtime. `phpunit.mariadb.xml` was confirmed to target only `praktika_p2_test`, but the local MySQL/MariaDB service was not running (`SQLSTATE[HY000] [2002] Connection refused`), so the filtered suite could not execute. The default test suite runs SQLite (`julianday`). The existing MariaDB test configuration remains available for CI or a machine with the database service running.
- No online payments, delivery, ratings, loyalty points, charts or fake placeholder data were added.
