# Restaurant and branch management API — Day 4

All paths require a Sanctum session, JSON `Accept`, and CSRF on writes. Success payloads use `{ "data": ... }`; paginated lists also have `meta.current_page`, `meta.last_page`, and `meta.total`. Validation errors return 422 with `errors`; forbidden global operations return 403, and unauthorized resource IDs return 404. Invalid lifecycle transitions return 409. The React API client sends session cookies and the CSRF header.

## Platform administrator

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/business-categories` | Active categories from database (for restaurant forms) |
| GET | `/api/admin/categories` | Every category, active first, with `restaurants_count` |
| POST | `/api/admin/categories` | Create: `name` (2–160, unique), `slug` (lowercase-hyphen, unique), optional `description` (≤ 500). Starts active |
| PATCH | `/api/admin/categories/{category}` | Change `name`, `slug`, `description` and/or `is_active`. Deactivating hides the type from discovery filters and new restaurants; restaurants already in it keep it. There is no delete |
| GET | `/api/admin/overview` | Counts only: `restaurants` (`pending`, `approved`, `suspended`, `rejected`, `total`), `branches` (`active`, `suspended`, `total`), `categories` (`active`, `inactive`), `users` (`total`, `administrators`, `staff`, `customers`, `managers`, `suspended`) and `orders` (`live`, `waiting`, `last_24_hours`). No names, emails or records. Read-only |
| GET | `/api/admin/users` | Paginated accounts ordered by name; optional `search` (name or email, matched literally), `status` (`active`, `suspended`), `type` (`customer`, `staff`, `admin`), `page`, `per_page` (1–50). Returns `id`, `name`, `email`, `is_platform_admin`, `suspended_at`, `created_at` and active `memberships` (`branch_id`, `branch_name`, `restaurant_name`, `role`) only |
| POST | `/api/admin/users/{user}/suspend` | `reason` required (8–500). Refused with 422 for your own account, administrators and accounts already suspended |
| POST | `/api/admin/users/{user}/reactivate` | Refused with 422 when the account is not suspended |
| GET | `/api/admin/restaurants` | Paginated list; optional `search`, `status`, `business_category_id`, `page`, `per_page` (1–50) |
| POST | `/api/admin/restaurants` | Create pending restaurant |
| GET | `/api/admin/restaurants/{restaurant}` | Detail and branch summary |
| PATCH | `/api/admin/restaurants/{restaurant}` | Update profile fields only |
| POST | `/api/admin/restaurants/{restaurant}/approve` | Pending → approved |
| POST | `/api/admin/restaurants/{restaurant}/reject` | Pending → rejected; `reason` required |
| POST | `/api/admin/restaurants/{restaurant}/suspend` | Approved → suspended; `reason` required |
| POST | `/api/admin/restaurants/{restaurant}/reactivate` | Suspended → approved, only with prior `approved_by` and `approved_at` |
| GET | `/api/admin/branches` | Paginated branch list; optional `restaurant_id`, `status`, `page` |
| POST | `/api/admin/restaurants/{restaurant}/branches` | Create branch within restaurant |
| POST | `/api/admin/branches/{branch}/suspend` | Active → suspended; `reason` required |
| POST | `/api/admin/branches/{branch}/reactivate` | Suspended → active |

Category changes are audited as `business_category_created`, `business_category_updated`, `business_category_deactivated` and `business_category_reactivated`, with the before and after name, slug, description and active state. A save that changes nothing writes no entry. The administrator's screen is `/admin/categories`.

Account suspensions are audited as `user_suspended` (with the reason) and `user_reactivated`; see [authentication.md](../security/authentication.md#suspended-accounts) for what a suspension does to open sessions and sign-in. The administrator's screen is `/admin/users`.

Restaurant creation requires an active database `business_category_id`, `name`, and globally unique lowercase hyphenated `slug`. Optional fields: `description`, `contact_email`, `contact_phone`. Profile updates accept those same fields. The status and approval columns cannot be supplied as profile fields. Rejected restaurants are terminal in Day 4; a new submission would need a future explicit workflow. Reactivation retains the original approval actor and time; the reactivation audit event records the new actor and time. Suspending a restaurant does not erase branches or existing work.

Example create:

```json
{"business_category_id":1,"name":"Sofra Example","slug":"sofra-example","contact_email":"hello@example.invalid"}
```

Example successful response:

```json
{"data":{"id":4,"name":"Sofra Example","slug":"sofra-example","status":"pending","business_category_id":1,"category":{"id":1,"name":"Restaurant","slug":"restaurant"},"description":null,"contact_email":"hello@example.invalid","contact_phone":null,"approved_by":null,"approved_at":null,"branches_count":0}}
```

## Branch manager and administrator

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/manage/branches/{branch}` | Assigned branch profile |
| PATCH | `/api/manage/branches/{branch}` | Update allowed profile fields |
| GET | `/api/manage/branches/{branch}/overview` | Read-only overview ("Përmbledhja"), see below |
| GET | `/api/manage/branches/{branch}/opening-hours` | Weekly intervals |
| PUT | `/api/manage/branches/{branch}/opening-hours` | Replace full weekly schedule |
| GET | `/api/manage/branches/{branch}/pickup-settings` | Capacity configuration |
| PUT | `/api/manage/branches/{branch}/pickup-settings` | Replace capacity configuration |

An active manager membership on the exact branch is required for manager access. Kitchen, pickup, inactive managers, customers, and managers of other branches cannot manage it. Administrators can manage any branch. The server checks policy on the route model and rechecks manager membership under a row lock for writes. Neither restaurant ID nor branch ID in a payload grants access. Managers cannot change branch status, restaurant association, capacity of another branch, or their own membership through these endpoints.

The overview needs the same manager access as the orders screen (`BranchPolicy::manageOrders`): an active manager of the exact branch, or an administrator; anyone else gets 404. It returns `branch` (`id`, `name`, `restaurant_name`, `status`, `timezone`, `accepts_orders`, `open_now`); `counts` of live orders (`waiting` = pending, `accepted`, `preparing`, `ready`), `late` (accepted or preparing past `estimated_ready_at_utc`, the same rule as the kitchen and orders screens) and `completed_today` (since midnight in the branch timezone); `next_pickups`, the six soonest accepted, preparing or ready orders ordered by estimated ready time, then requested time (`id`, `status`, `customer_name`, `pickup_mode`, `requested_pickup_at_utc`, `estimated_ready_at_utc`, `item_count`, `late`, with no email or pickup code); and `access.kitchen` / `access.pickup`, which say whether the caller may open those screens (a manager may not unless they also hold that role, so the screen explains this instead of linking to a 404). It writes nothing and uses a fixed number of queries.

Branch creation requires `name`, `slug`, `address_line_1`, `city`. Profile fields additionally include optional `address_line_2`, `postal_code`, `contact_email`, `contact_phone`, `latitude`, `longitude`, `pickup_instructions`, and `timezone`. Coordinates must both be present or both null, latitude −90…90, longitude −180…180. Timezone must be a valid IANA name (`Europe/Pristina` is not one and is refused); default is `Europe/Belgrade`, the zone Kosovo uses. Slugs are unique within each restaurant. Unexpected fields are rejected.

Opening hours use ISO weekdays 1=Monday through 7=Sunday and 24-hour branch-local `HH:MM` wall-clock times. `closes_next_day=true` explicitly represents an overnight interval, up to 24 hours; a day with no intervals is closed. Multiple nonoverlapping intervals per day are allowed. The full `intervals` array is replaced atomically; `[]` closes all days. Overlap checks include the Sunday/Monday boundary. For Day 10 slot generation, convert local wall times using the branch timezone, skip nonexistent daylight-saving times, and choose one occurrence of repeated times consistently; no UTC slots are generated today.

Example:

```json
{"intervals":[{"weekday":1,"opens_at":"09:00","closes_at":"12:00","closes_next_day":false},{"weekday":1,"opens_at":"17:00","closes_at":"01:00","closes_next_day":true}]}
```

Pickup settings are `pickup_enabled` (boolean), `max_pickup_orders_per_slot` (1–100, default 8), `slot_interval_minutes` (5/10/15/20/30/60, default 15), `advance_booking_days` (1–30, default 7), and `default_prep_minutes` (1–240, existing default 20). PUT requires all five. Day 10 will generate concrete UTC slots from these settings and opening hours, then reserve capacity with row locks and transactions. Today there is no slot allocation, order placement, or scheduling API. `Branch::acceptsNewPickupOrders()` is the preliminary domain gate: restaurant approved, branch active, and pickup enabled. Later scheduling must additionally check opening hours and remaining capacity.

All successful mutations write an audit row in the same transaction with actor, subject type/ID, branch ID where relevant, action, timestamp, and safe before/after values. Reason is in the after snapshot for required transitions. Invalid or denied requests write no audit event. Passwords and tokens are never included.
