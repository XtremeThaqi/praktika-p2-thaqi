# Restaurant and branch management API

These endpoints need a signed-in session (Sanctum cookie) and a CSRF token on writes. Answers are wrapped in `{ "data": ... }`, and lists also have `meta.current_page`, `meta.last_page` and `meta.total`.

Errors: `422` for invalid input, `403` when a non-admin calls an admin route, `404` for a branch or restaurant you may not see, `409` for a status change that isn't allowed (for example approving a restaurant twice).

## Platform administrator only

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/admin/overview` | Counts of restaurants, branches, categories, users and orders. No names or emails. |
| GET | `/api/admin/business-categories` | Active restaurant types, for forms |
| GET | `/api/admin/categories` | All restaurant types, with `restaurants_count` |
| POST | `/api/admin/categories` | Create a type: `name`, `slug`, optional `description` |
| PATCH | `/api/admin/categories/{category}` | Change `name`, `slug`, `description` or `is_active`. Types are never deleted. |
| GET | `/api/admin/users` | Accounts, filtered by `search`, `status` (`active`, `suspended`) and `type` (`customer`, `staff`, `admin`) |
| POST | `/api/admin/users/{user}/suspend` | Suspend an account; `reason` required. Not allowed for yourself or another admin. |
| POST | `/api/admin/users/{user}/reactivate` | Lift a suspension |
| GET | `/api/admin/restaurants` | Restaurants, filtered by `search`, `status` and `business_category_id` |
| POST | `/api/admin/restaurants` | Create a restaurant (starts as `pending`): `business_category_id`, `name`, `slug`, optional `description`, `contact_email`, `contact_phone` |
| GET | `/api/admin/restaurants/{restaurant}` | One restaurant with its branches |
| PATCH | `/api/admin/restaurants/{restaurant}` | Edit the profile fields above |
| POST | `/api/admin/restaurants/{restaurant}/approve` | pending → approved |
| POST | `/api/admin/restaurants/{restaurant}/reject` | pending → rejected; `reason` required |
| POST | `/api/admin/restaurants/{restaurant}/suspend` | approved → suspended; `reason` required |
| POST | `/api/admin/restaurants/{restaurant}/reactivate` | suspended → approved |
| GET | `/api/admin/branches` | Branches, filtered by `restaurant_id` and `status` |
| POST | `/api/admin/restaurants/{restaurant}/branches` | Add a branch: `name`, `slug`, `address_line_1`, `city` and the optional profile fields below |
| POST | `/api/admin/branches/{branch}/suspend` | active → suspended; `reason` required |
| POST | `/api/admin/branches/{branch}/reactivate` | suspended → active |

## Branch manager (or administrator)

Only an active manager of that exact branch, or an administrator, can use these. Everyone else gets `404`.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/manage/branches/{branch}` | The branch profile |
| PATCH | `/api/manage/branches/{branch}` | Edit the profile |
| GET | `/api/manage/branches/{branch}/overview` | What needs attention now: counts of waiting, accepted, preparing, ready and late orders, orders collected today, and the next six pickups |
| GET | `/api/manage/branches/{branch}/opening-hours` | Weekly opening hours |
| PUT | `/api/manage/branches/{branch}/opening-hours` | Replace the whole week |
| GET | `/api/manage/branches/{branch}/pickup-settings` | Pickup settings |
| PUT | `/api/manage/branches/{branch}/pickup-settings` | Replace the pickup settings |

**Branch profile fields:** `name`, `slug`, `address_line_1`, `city`, and optional `address_line_2`, `postal_code`, `contact_email`, `contact_phone`, `latitude` and `longitude` (both or neither), `pickup_instructions` and `timezone`. The timezone must be a valid IANA name; the default is `Europe/Belgrade`, the zone Kosovo uses. A manager can't change the branch status or its restaurant.

**Opening hours** are a list of intervals. Weekdays run from 1 (Monday) to 7 (Sunday), times are local `HH:MM`, and `closes_next_day: true` marks a shift that ends after midnight. A day with no interval is closed, and intervals may not overlap.

```json
{"intervals":[{"weekday":1,"opens_at":"09:00","closes_at":"12:00","closes_next_day":false},{"weekday":1,"opens_at":"17:00","closes_at":"01:00","closes_next_day":true}]}
```

**Pickup settings** (all five required):

| Field | Allowed values | Default |
| --- | --- | --- |
| `pickup_enabled` | true / false | |
| `max_pickup_orders_per_slot` | 1–100 | 8 |
| `slot_interval_minutes` | 5, 10, 15, 20, 30 or 60 | 15 |
| `advance_booking_days` | 1–30 | 7 |
| `default_prep_minutes` | 1–240 | 20 |

## Audit log

Every successful change (and every status change with its reason) is saved in `audit_logs` with who did it and the values before and after. Passwords and tokens are never stored there. What a suspended account can still do is explained in [authentication.md](../security/authentication.md#suspended-accounts).
