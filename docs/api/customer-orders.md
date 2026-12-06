# Customer orders API

All routes are under `/api` and need a signed-in customer (`401` otherwise). A customer only ever sees their own orders; someone else's order returns `404`, so its existence isn't even confirmed.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/public/branches/{branch}/pickup-slots?date=YYYY-MM-DD` | Free pickup slots for a day. Public. |
| POST | `/api/orders` | Place an order |
| GET | `/api/orders` | Your orders, newest first, 20 per page |
| GET | `/api/orders/{order}` | One order, for the tracking page |
| POST | `/api/orders/{order}/cancel` | Cancel while the order is still `pending`; `409` once the restaurant has accepted it |
| GET | `/api/orders/{order}/pickup-code` | The QR / manual pickup code, see [pickup-handover.md](pickup-handover.md) |
| GET | `/api/notifications` | Your notifications, 20 per page |
| GET | `/api/notifications/unread-count` | `{ "unread_count": 2 }` |
| PATCH | `/api/notifications/{notification}/read` | Mark one as read |

## Pickup slots

Each slot has `starts_at`, `ends_at` and `remaining` places. Slots come from the branch's opening hours and pickup settings. Past times and days beyond `advance_booking_days` return an empty list.

## Placing an order

The request needs an `Idempotency-Key` header. Sending the same key again returns the same order instead of creating a second one.

```json
{
  "branch_id": 1,
  "pickup_mode": "scheduled",
  "scheduled_slot_start": "2026-12-06T18:00:00+01:00",
  "expected_total_cents": 1030,
  "lines": [{ "product_id": 10, "choice_ids": [19, 20], "quantity": 1, "note": "" }]
}
```

- `pickup_mode` is `asap` or `scheduled`. A scheduled order needs exactly one `scheduled_slot_start`.
- 1 to 20 lines, quantity 1–20, each choice at most once.
- The server works out the price itself. If it differs from `expected_total_cents`, the answer is `409 price_changed` with the new total, so the customer can confirm it.
- Other `409` codes: `closed` (no ASAP orders right now), `cart_invalid` (an item is unavailable), `slot_unavailable`, `slot_full`, `idempotency_conflict`.

The order starts as `pending` and is paid at the counter.

## The order

```json
{
  "data": {
    "id": 32,
    "restaurant": { "id": 1, "name": "Demo Pizzeria Ardhi" },
    "branch": { "id": 1, "name": "Qendër", "city": "Lipjan", "timezone": "Europe/Belgrade", "pickup_instructions": "…", "address_line_1": "Rruga Demo 1", "opening_hours": [] },
    "status": "pending",
    "status_version": 1,
    "can_cancel": true,
    "pickup_mode": "asap",
    "requested_pickup_at_utc": null,
    "estimated_ready_at_utc": null,
    "total_cents": 350,
    "payment": { "status": "unpaid" },
    "server_time_utc": "2026-12-05T21:00:00+00:00",
    "items": [{ "id": 51, "product_name_snapshot": "Garlic bread", "quantity": 1, "unit_price_cents": 350, "line_total_cents": 350, "note": null, "options": [] }],
    "status_history": [{ "version": 1, "from_status": null, "to_status": "pending", "reason": null, "changed_at_utc": "2026-12-05T20:55:01+00:00" }],
    "ready_time_history": []
  }
}
```

The list returns the same fields, except the branch's address, phone and opening hours. Item names and prices are copies from when the order was placed. Staff names, station details and the pickup code are never included.

Statuses: `pending` → `accepted` → `preparing` → `ready` → `completed`, or `rejected` / `cancelled`.

## Live updates

- Order changes are broadcast on the private channel `private-orders.{orderId}`. Only the customer who placed the order can join it; `POST /api/broadcasting/auth` checks this.
- Notifications ("Ready for pickup", "Pickup time changed") are saved first and then pushed on `private-users.{userId}`. A user can only join their own channel (`403` for someone else's, `401` for a guest). If the push fails, the notification is still saved and the order change still happens.
