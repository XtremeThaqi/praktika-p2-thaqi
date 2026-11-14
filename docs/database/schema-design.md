# Database architecture and integrity rules

## Scope and identity model

Day 2 implemented the first five product tables: `users` (extended from Laravel's Day 1 migration), `business_categories`, `restaurants`, `branches`, and `staff_memberships`. Day 3 added `audit_logs`. Day 4 added `opening_hours` and branch pickup settings. Day 5 added the six menu tables documented in [menu-architecture.md](menu-architecture.md). All remaining product tables in the [ER diagram](er-diagram.md) are **designed only**. Laravel's `password_reset_tokens`, `sessions`, `cache`, `cache_locks`, `jobs`, `job_batches`, and `failed_jobs` are framework tables, not restaurant entities.

There is one primary business category per restaurant (`restaurants.business_category_id`). Categories are data, not hardcoded restaurant types. If multiple tags become a product requirement, add a separate restaurant-category pivot; do not overload the primary category field.

A visitor has no `users` row. A registered user is a customer by default. `users.is_platform_admin` marks a global administrator and is excluded from normal mass assignment; only trusted CLI provisioning may set it. A user may also have a single `manager`, `kitchen`, or `pickup` role **per branch** in `staff_memberships`, and may hold different roles at different branches. The unique `(user_id, branch_id)` key prevents duplicate assignments. Deactivation uses `is_active=false`; historical membership rows remain. Day 3 validates writes and checks active membership on protected endpoints.

## Implemented tables and exact keys

| Table | Purpose and significant columns | Keys and indexes | Delete/deactivate rule |
| --- | --- | --- | --- |
| `users` | Laravel identity; `is_platform_admin BOOLEAN NOT NULL DEFAULT false` added without changing existing accounts. | `id` PK; `email` unique from Day 1. | No new cascading relationship. Referenced users cannot be hard deleted while assigned or recorded as an approver. |
| `business_categories` | Global restaurant types; `name`, `slug`, optional `description`, `is_active`. | `id` PK; `slug` unique. | Deactivate with `is_active=false`; restaurants restrict hard deletion. |
| `restaurants` | Business profile; `business_category_id`, `name`, `slug`, optional description/contact, `status`, optional `approved_at` and `approved_by`. | `id` PK; `slug` unique; FK `business_category_id → business_categories.id`; FK `approved_by → users.id`; indexes `(business_category_id, status)` and `status`. | `pending`, `approved`, `suspended`, `rejected`. Branches restrict hard deletion. Suspension stops new orders later but leaves active orders manageable. |
| `branches` | Restaurant pickup location; `restaurant_id`, `name`, scoped `slug`, address/city, optional contact/coordinates/pickup instructions, `timezone`, `default_prep_minutes`, `status`; Day 4 adds `pickup_enabled`, `max_pickup_orders_per_slot`, `slot_interval_minutes`, `advance_booking_days`. | `id` PK; FK `restaurant_id → restaurants.id`; unique `(restaurant_id, slug)`; indexes `(restaurant_id, status)` and `(city, status)`. | `active` or `suspended`. Staff memberships restrict hard deletion; later order FKs must also restrict it. Preliminary eligibility requires active branch, approved restaurant, and enabled pickup. |
| `staff_memberships` | One branch-level role per employee and branch; `user_id`, `branch_id`, `role`, `is_active`. | `id` PK; FKs to `users.id` and `branches.id`; unique `(user_id, branch_id)`; index `(branch_id, role, is_active)`. | `manager`, `kitchen`, `pickup`; set `is_active=false` instead of removing assignments with history. |
| `audit_logs` (Day 3) | Actor, branch, typed subject ID, action, JSON before/after snapshots, creation timestamp. | `id` PK; nullable `actor_user_id → users.id` and `branch_id → branches.id` FKs; indexes `(subject_type, subject_id)`, `(branch_id, created_at)`, `(actor_user_id, created_at)`. | Append-only through application endpoints. Both FKs restrict deletion; CLI provisioning records a null actor. No passwords or tokens in snapshots. |
| `opening_hours` (Day 4) | Weekly branch-local intervals: `branch_id`, ISO `weekday` 1–7, `opens_at`, `closes_at`, `closes_next_day`. | `id` PK; FK `branch_id → branches.id`; unique `(branch_id, weekday, opens_at)` and matching index. | Full schedule replacement is atomic and audited. No interval on a day means closed. Overnight and overlap validation, including the week boundary, runs in the API. Branch deletion is restricted. |

Status and role values are kept as short strings for portability between MariaDB 10.4 and SQLite tests. Day 3 staff membership and Day 4 management write paths validate permissions on the server. Coordinates are both nullable because some branches may not have a verified map point; Day 4 validation requires both or neither and checks ranges. Contacts and descriptions are nullable because a legitimate business may not publish every contact channel. Core names, slugs, location address/city, FKs, statuses, and timestamps are required.

## Implemented Day 5 menu tables

| Table | Implemented purpose and key summary |
| --- | --- |
| `menu_categories` | Branch-owned menu sections; FK `branch_id`; unique `(branch_id, slug)`, index `(branch_id, sort_order)`. |
| `products` | Branch-owned offerings with category and optional station FKs; integer `price_cents` and `prep_minutes`, availability; indexes `(branch_id, is_available)` and `(menu_category_id, sort_order)`. Ensure menu category and station belong to the same branch. |
| `option_groups` | Branch-owned customization groups; FK `branch_id`; unique `(branch_id, slug)`. |
| `option_choices` | Choices within a group; FK `option_group_id`, signed `price_delta_cents`; unique `(option_group_id, slug)`. |
| `product_option_groups` | Product-to-option-group many-to-many link; FKs `product_id`, `option_group_id`; unique pair, min/max selections, sort order. Product and group must belong to one branch. |
| `stations` | Branch kitchen stations; FK `branch_id`; unique `(branch_id, slug)`, active flag. |

The exact columns, composite branch foreign keys, CHECK constraints, indexes, pricing and authorization boundaries are in [menu-architecture.md](menu-architecture.md). These six tables are implemented, not deferred.

## Deferred entity catalogue

The keys below are the intended contract for later migrations. Exact column lengths and secondary indexes may be refined when their workflows are implemented; Days 1–5 do not create these remaining tables.

| Table | Purpose, foreign keys, and integrity/index plan |
| --- | --- |
| `pickup_slots` | Actual UTC pickup intervals; FK `branch_id`; capacity and reserved count; unique `(branch_id, starts_at_utc)`, index `(branch_id, starts_at_utc, ends_at_utc)`. Reserve/release under row lock and a transaction; enforce `0 ≤ reserved_count ≤ capacity`. |
| `orders` | Branch/customer order; FKs `branch_id`, `customer_id → users.id`, optional `pickup_slot_id`; status/version, requested and estimated pickup times, `total_cents`; indexes `(branch_id, status, estimated_ready_at_utc)` and `(customer_id, created_at)`. Slot must belong to the order branch. |
| `order_items` | FK `order_id`, FK `product_id`; product name and unit-price snapshots, quantity, `line_total_cents`; index `order_id`. Product hard deletion restricted. |
| `order_item_options` | FK `order_item_id`, FK `option_choice_id`; name and price-delta snapshots; index `order_item_id`. Choice hard deletion restricted. |
| `item_preparation_statuses` | Append-only item/station work events; FKs `order_item_id`, `station_id`, `changed_by → users.id`; index `(order_item_id, changed_at_utc)`. |
| `order_status_history` | Append-only status transitions with actor, reason and version; FKs `order_id`, `changed_by`; unique `(order_id, version)`, index `(order_id, changed_at_utc)`. |
| `ready_time_history` | Append-only estimate changes with old/new UTC times, reason and actor; FKs `order_id`, `changed_by`; index `(order_id, created_at)`. |
| `notifications` | Persistent in-app messages; FKs `user_id`, optional `order_id`; index `(user_id, read_at_utc, created_at)`. |
| `payments` | One row per order for pickup payment state and amount; unique FK `order_id`, optional FK `recorded_by → users.id`; index `(status, paid_at_utc)`. Status is independent of order status. |
| `pickup_tokens` | One random token per order, stored only as a hash; unique FK `order_id`, unique `token_hash`, optional FK `verified_by`; index `expires_at_utc`. Consumed once in a transaction. QR contains no personal data. |
| `idempotency_keys` | Retry deduplication; FKs `user_id`, `branch_id`, optional `order_id`; unique `(user_id, key)`, request hash and expiry index. Same key with different payload is rejected. |

## Cross-branch isolation and history

Every branch-owned future table carries `branch_id` directly or reaches it through a required parent. The API must derive allowed branch IDs from active staff memberships on **every request and private WebSocket channel**, then scope queries and mutations by that branch. A browser-supplied restaurant, branch, product, or order ID is never authorization evidence. For associations with two branch-owned parents (product/category, product/option group, order/pickup slot), use composite FKs where practical and transactional server validation in all cases so IDs from different branches cannot be linked.

All core FKs use `RESTRICT` rather than cascade. Future order/item/history/payment/token FKs must do the same. Delete operations should deactivate a restaurant, branch, product, category, or membership; historical records and snapshots remain. The eventual order workflow uses transactions, idempotency keys, status version checks or row locks, and post-commit event publication. Migrations must never reset the live `praktika_p2` database merely to apply a new schema.

Amounts are integers in euro cents, including signed option deltas; totals are calculated by Laravel from stored product and option prices and copied into order snapshots. Never trust frontend totals or use floating-point money. Persist operational instants in UTC. Interpret branch opening hours in `branches.timezone` (`Europe/Pristina` initially) and convert displayed times to that zone. Store the requested pickup time separately from the confirmed `estimated_ready_at_utc`.

## Migration and seed commands

From `backend/`, after setting the MySQL credentials in `.env`:

```powershell
php artisan migrate
php artisan migrate:status
php artisan db:seed
```

`php artisan db:seed` adds only fictional foundation data and is safe to rerun. It does not create known production passwords. Never run `migrate:fresh` on a database whose data must be preserved.
