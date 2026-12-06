# Day 10 progress

## Implemented

- Added additive ordering migrations and Eloquent models for slots, orders, snapshots, status history, payments and idempotency keys.
- Added public pickup-slot availability using branch opening hours/timezone and configured slot settings.
- Added authenticated customer order creation, listing, detail and pending cancellation routes.
- Recalculates menu prices server-side and returns `409 price_changed` before creating records when the confirmed total is stale.
- Reserves/releases scheduled capacity inside the order transaction with row locking and creates immutable snapshots, initial pending history and unpaid payment records.
- Added frontend API contracts for stable-idempotent order submission, slot availability and customer order history.

## Verification actually performed

- PHP syntax checks passed for the new controller, models and migration.
- Full `php artisan test --compact` was started but produced no output and was stopped; no test-suite result is claimed.
- `php artisan migrate --env=testing --force --no-interaction` did not complete in the available local environment; no database migration result is claimed.
- Browser, frontend build and CI verification are still outstanding.

## Focused backend test audit

- Added `backend/tests/Feature/OrderPlacementTest.php` covering order creation, validation, price changes, idempotency, rollback, snapshots, cancellation, ownership, history and read-only pickup availability.
- Added `backend/tests/Feature/MariaDbOrderConcurrencyTest.php`, which uses two independent workers and transactions when run with the isolated MariaDB configuration; it supports both `pcntl_fork` and Windows `proc_open`.
- SQLite result: 126 tests passed, 670 assertions, with the MariaDB-only concurrency test skipped under the SQLite configuration.
- `Blueprint::check()` is unavailable in the installed Laravel version. Pickup-slot capacity invariants are enforced with SQLite and MariaDB triggers, and the migration drops those triggers during rollback.
- MariaDB result: the isolated concurrency test passed with 1 test and 6 assertions; the isolated capacity constraint tests passed with 2 tests and 6 assertions against MariaDB 10.4.32.
- Local PHP timezone data does not include the `Europe/Pristina` alias; focused tests use `Europe/Belgrade`, which has the same DST rules, and document this environment limitation.
