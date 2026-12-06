# Day 2 progress — November 11, 2026

## Implemented today

- Designed all 24 product entities in the [ER diagram](../database/er-diagram.md) and documented keys, cardinality, indexes, isolation, money, time, and deletion rules in the [schema design](../database/schema-design.md).
- Added five additive migrations: `is_platform_admin` on `users`, plus `business_categories`, `restaurants`, `branches`, and `staff_memberships`.
- Added `BusinessCategory`, `Restaurant`, `Branch`, and `StaffMembership` models, with the corresponding relationships on `User`. Added factories for the four new models.
- Added a repeatable `FoundationDemoSeeder` and made it the default database seeder. The records are explicitly fictional; passwords are random and no login feature exists yet.
- Preserved the Day 1 frontend and health API without source changes.

## Designed, not migrated

The remaining 19 product entities are `menu_categories`, `products`, `option_groups`, `option_choices`, `product_option_groups`, `stations`, `opening_hours`, `pickup_slots`, `orders`, `order_items`, `order_item_options`, `item_preparation_statuses`, `order_status_history`, `ready_time_history`, `notifications`, `audit_logs`, `payments`, `pickup_tokens`, and `idempotency_keys`. Authentication, authorization, restaurant management APIs, menus, and all ordering workflows remain deferred.

## Verification

- Laravel tests: **19 passed, 48 assertions**, including the Day 1 health tests, relationships, global admin default/guard, unique keys, invalid foreign keys, restricted deletion, and repeatable seeding. Tests use in-memory SQLite.
- Laravel Pint: passed.
- Frontend lint and production build: passed. A 390 px browser regression check loaded the unchanged homepage, received HTTP 200 from `/api/health`, showed “API connected,” and reported no page errors or horizontal overflow.
- MariaDB 10.4.32: the existing `praktika_p2` database contained only Day 1 framework tables and zero users before migration. All five new migrations ran as batch 2 without resetting existing tables; `migrate:status` reported all as ran.
- Seeding the MariaDB database twice produced **6 categories, 3 restaurants, 4 branches, 5 users, and 4 memberships** with no duplicates. The demo pizzeria has two branches and its demo manager has two branch memberships.
- MariaDB rejected a duplicate `(user_id, branch_id)` with error 1062 and an invalid staff user FK with error 1452. The membership count remained four. `information_schema` confirmed all new foreign keys use `RESTRICT` on deletion.
- GitHub Actions [pull-request run 43019861774](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/43019861774) completed successfully; both backend and frontend jobs passed.

The XAMPP MariaDB process was stopped at the start of verification; it was started locally. No `migrate:fresh`, database reset, destructive migration, or change to Project 01 was used. Direct role/status value validation and authorization are for the Day 3 write endpoints; no such endpoints exist yet.

## Local commands and Day 3 handoff

Set the local MySQL credentials in `backend/.env`, start MariaDB, then from `backend/` run:

```powershell
php artisan migrate
php artisan migrate:status
php artisan db:seed
php artisan test
php vendor/bin/pint --test
```

`php artisan db:seed` is optional and safe to rerun; do not use the random-password demo accounts for login. Day 3 should add registration/authentication, ensure public signup cannot set `is_platform_admin` or staff roles, validate allowed role/status values and transitions, and enforce active branch membership on every protected request. The database is ready for that work, while the rest of the ER design awaits later migrations.

[Pull Request #2](https://github.com/XtremeThaqi/praktika-p2-thaqi/pull/2) targets `main` and remains open for review.
