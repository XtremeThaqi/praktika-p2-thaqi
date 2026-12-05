# Customer orders API

Signed-in customers read their own orders through these routes. All are under `/api`, need an authenticated session (`401` otherwise), and use the standard JSON error envelope. A customer only ever sees orders they placed: another customer's order ID returns `404`, so its existence is not confirmed, and the list contains only the caller's orders.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/orders` | The caller's orders, newest first, 20 per page |
| `GET` | `/api/orders/{order}` | One of the caller's orders, for tracking |
| `POST` | `/api/orders/{order}/cancel` | Cancel one of the caller's pending orders; returns the same shape as the detail route. `409` once the order is no longer pending (for example, the restaurant accepted it first); nothing changes |

Placing an order (`POST /api/orders`) is not covered here. The pickup code (`GET /api/orders/{order}/pickup-code`) is described in [pickup handover](pickup-handover.md).

The customer projection never includes staff identities, payment amounts or records, station assignments, pickup tokens or other internal fulfillment fields.

## Order list

`GET /api/orders?page=2` returns a Laravel paginator in `data` (`data.data`, `data.current_page`, `data.last_page`, `data.total` and the usual links). Each order has the fields below, except the branch's detail-only fields.

The list makes a fixed number of database queries per page, however many orders it holds: branches, restaurants, items with options, payments and both histories are eager loaded.

## Order detail

`GET /api/orders/{order}`:

```json
{
  "data": {
    "id": 32,
    "branch_id": 1,
    "restaurant": { "id": 1, "name": "Demo Pizzeria Ardhi" },
    "branch": {
      "id": 1,
      "name": "Qendër",
      "city": "Lipjan",
      "timezone": "Europe/Belgrade",
      "pickup_instructions": "Fictional demo pickup point. Present your pickup code at the counter.",
      "address_line_1": "Rruga Demo 1",
      "address_line_2": null,
      "postal_code": null,
      "contact_phone": null,
      "opening_hours": [
        { "weekday": 1, "opens_at": "00:00", "closes_at": "23:59", "closes_next_day": false }
      ]
    },
    "pickup_mode": "asap",
    "requested_pickup_at_utc": null,
    "estimated_ready_at_utc": null,
    "preparation_started_at_utc": null,
    "capacity_released_at_utc": null,
    "status": "pending",
    "status_version": 1,
    "can_cancel": true,
    "total_cents": 350,
    "payment": { "status": "unpaid" },
    "server_time_utc": "2026-12-05T21:00:00+00:00",
    "created_at": "2026-12-05T20:55:01+00:00",
    "items": [
      {
        "id": 51,
        "product_name_snapshot": "Demo Garlic bread",
        "quantity": 1,
        "unit_price_cents": 350,
        "line_total_cents": 350,
        "note": null,
        "options": []
      }
    ],
    "status_history": [
      { "version": 1, "from_status": null, "to_status": "pending", "reason": null, "changed_at_utc": "2026-12-05T20:55:01+00:00" }
    ],
    "ready_time_history": []
  }
}
```

### Field notes

| Field | In list | In detail | Notes |
| --- | --- | --- | --- |
| `restaurant` | yes | yes | `{ id, name }` of the branch's restaurant, or `null` if the branch is missing. |
| `can_cancel` | yes | yes | `true` while the customer may still cancel. Computed from the same rule the cancel route enforces (`OrderWorkflow::CUSTOMER_CANCELLABLE_STATUSES`, today only `pending`). Added in Phase 6a. |
| `branch.id`, `name`, `city`, `timezone`, `pickup_instructions` | yes | yes | Unchanged. `pickup_instructions` is `null` when none are saved. |
| `branch.address_line_1`, `address_line_2`, `postal_code` | no | yes | `null` when missing or blank. |
| `branch.contact_phone` | no | yes | `null` when missing or blank. Never filled in. |
| `branch.opening_hours` | no | yes | The branch's saved hours, sorted by `weekday` (1 = Monday … 7 = Sunday) then `opens_at`. Times are `HH:MM` in `branch.timezone`; `closes_next_day` marks a shift that ends after midnight. `null` when the branch has no saved hours. These are the branch's current hours, not a snapshot from when the order was placed. |

All other fields are unchanged. `restaurant` and the branch fields above were added in Phase 5b; no existing field was renamed or removed.

## Live notifications

Customer notifications (`order_ready`, `deadline_changed`) are still saved to the database and read through `/api/notifications` as before. Since Phase 6a each one is also broadcast on the customer's private channel `private-users.{userId}`.

- Authorization (`POST /api/broadcasting/auth`): a signed-in user may join only their own `users.{id}` channel; another user's channel is `403`, a guest is `401`.
- Event: Laravel's `Illuminate\Notifications\Events\BroadcastNotificationCreated` (Echo's `.notification()` listener). The payload is the saved notification's data (`kind`, `title`, `message`, `order_id`, `tracking_path`, and `estimated_ready_at_utc` for deadline changes) plus the notification `id` and `type`.
- A failed broadcast never fails the order change or loses the saved notification: the publisher logs it. Clients should treat the broadcast as a prompt and read the unread count from the API.
