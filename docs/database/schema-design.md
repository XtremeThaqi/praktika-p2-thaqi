# Database design

Sofra uses MySQL/MariaDB (SQLite in tests). The [ER diagram](er-diagram.md) shows every table; this page explains the rules behind them.

## Users and roles

- A visitor has no account. Everyone who registers is a customer.
- `users.is_platform_admin` marks a platform administrator. It can't be set through the API, only with the `sofra:admin-create` command.
- Staff roles are per branch, in `staff_memberships`: `manager`, `kitchen` or `pickup`. A user has at most one role per branch (unique `user_id, branch_id`) but can work at several branches. Removing someone sets `is_active = false`, so the history stays.

## Main tables

| Area | Tables |
| --- | --- |
| Restaurants | `business_categories`, `restaurants` (status `pending`, `approved`, `suspended` or `rejected`), `branches` (status `active` or `suspended`, timezone, pickup settings), `opening_hours`, `staff_memberships` |
| Menu | `menu_categories`, `products`, `stations`, `option_groups`, `option_choices`, `product_option_groups` (see [menu-architecture.md](menu-architecture.md)) |
| Orders | `pickup_slots`, `orders`, `order_items`, `order_item_options`, `order_status_history`, `order_item_preparation_events`, `ready_time_history`, `payments`, `pickup_tokens`, `idempotency_keys` |
| Other | `notifications`, `audit_logs` |

## Rules

- **Branch isolation.** Every branch-owned row has a `branch_id`, directly or through its parent. The API works out which branches a user may see from their active memberships on every request and private channel. An ID sent by the browser is never proof of permission.
- **No cascading deletes.** All foreign keys use `RESTRICT`. Restaurants, branches, products and memberships are deactivated, not deleted, so old orders keep their history.
- **Money** is stored as whole euro cents (integers, never floats). The server calculates every total from the stored prices and copies names and prices into the order, so later menu changes don't rewrite old orders.
- **Time** is stored in UTC. Opening hours and pickup slots are read in the branch's own timezone (default `Europe/Belgrade`, the zone Kosovo uses).
- **Orders** are created in one transaction with row locks on the pickup slot, and an idempotency key stops a double click from creating two orders.
- **Pickup codes** are stored only as a hash and can be used once. The QR code holds no personal data.
- **Audit log.** Admin and staff changes are written to `audit_logs` with before/after snapshots, never with passwords or tokens.

## Commands

From `backend/`:

```powershell
php artisan migrate
php artisan migrate:status
php artisan db:seed            # small fictional data for tests
php artisan sofra:demo-seed    # full demo data (local only)
```

Never run `migrate:fresh` on a database whose data you need to keep.
