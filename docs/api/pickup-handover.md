# Pickup code, payment and handover API — Day 15

Day 15 adds the customer pickup credential and the authorized pickup-station workflow. Every endpoint requires a Sanctum-authenticated session and returns JSON. Authorization is checked on the server against persisted branch memberships, never against a branch or order identifier supplied by the browser.

## Customer pickup code

### `GET /api/orders/{order}/pickup-code`

The owning customer retrieves the pickup credential for one of their orders. Another customer receives `404`, and an unauthenticated request receives `401`.

```json
{
  "data": {
    "order_id": 42,
    "status": "ready",
    "available": true,
    "used": false,
    "code": "ABCD1234EFGH5678JKMNPQRS",
    "message": null
  }
}
```

- The code is a cryptographically random 24-character value from the unambiguous alphabet `0-9 A-H J K M N P-T V-Z` (no `I`, `L`, `O` or `U`).
- It is unique per order, unrelated to the public order ID and contains no customer, order or payment data.
- The QR encodes only this code. Manual entry accepts spaces, dashes, lowercase letters, and maps `O`/`I`/`L` to `0`/`1`/`1`.
- The code is stored as a SHA-256 hash plus an encrypted copy for the owner. It is never written to logs or broadcast payloads.
- `available` is false after the token is used or the order reaches a terminal state. `code` is then `null` and `message` explains why. The credential therefore cannot be reactivated after completion.
- Idempotent order creation returns the same order and therefore the same pickup code.

## Pickup station

All pickup-station routes require an active `pickup` membership on the addressed branch. Platform administrators are also allowed. Managers, kitchen staff, customers and pickup staff from another branch receive `404`.

### `GET /api/pickup/branches/{branch}/orders`

Returns up to 50 `ready` orders for the branch, ordered by estimated ready time and then ID. The projection contains the order number, branch, status, pickup times, total, customer display name, payment state, item snapshots/options/notes, and completion actor/time. It excludes customer email/phone, staff histories and station assignments.

```json
{
  "data": [
    {
      "id": 42,
      "branch_id": 4,
      "branch": { "id": 4, "name": "Qendër", "timezone": "Europe/Pristina" },
      "status": "ready",
      "status_version": 4,
      "pickup_mode": "asap",
      "requested_pickup_at_utc": "2026-11-25T17:00:00+00:00",
      "estimated_ready_at_utc": "2026-11-25T17:25:00+00:00",
      "total_cents": 900,
      "server_time_utc": "2026-11-25T17:10:00+00:00",
      "customer": { "id": 7, "name": "Demo Customer" },
      "payment": { "status": "unpaid", "amount_cents": 900, "paid_at_utc": null, "recorded_by": null },
      "items": [],
      "completed_at_utc": null,
      "completed_by": null
    }
  ],
  "meta": { "server_time_utc": "2026-11-25T17:10:00+00:00" }
}
```

### `POST /api/pickup/branches/{branch}/verify`

Body: `{"code":"ABCD1234EFGH5678JKMNPQRS"}`. The endpoint is rate limited to 20 requests per minute per user/IP.

- `200` returns the same pickup projection as the queue.
- `404` with `code: "pickup_code_invalid"` for an unknown code, a code belonging to another branch, or a code that is not valid for the addressed order.
- `409` with `code: "pickup_code_used"` when the token was already consumed.
- `409` with `code: "pickup_not_ready"` when the order is not `ready`.

Verification is read-only: it does not consume the token, record payment or complete the order.

### `POST /api/pickup/branches/{branch}/orders/{order}/payment`

Records payment at pickup using the existing `payments` row.

- Only a `ready` order can be paid. Other states return `409`.
- The first request changes `unpaid` to `paid`, stores `paid_at_utc` and the acting staff member in `recorded_by`.
- Repeating the request while the order is still ready returns the paid payment without creating another row or changing the order status/history.
- No online gateway, card data or refund flow is implemented.

### `POST /api/pickup/branches/{branch}/orders/{order}/handover`

Body: `{"code":"ABCD1234EFGH5678JKMNPQRS"}`.

The handover is atomic inside one database transaction with row locks on the order, token and payment:

1. The order must be `ready` and belong to the addressed branch.
2. Every order item must be completed and packaging must be confirmed.
3. The supplied code must match the order's unused token.
4. The payment must be `paid`.
5. The token is marked used with the acting staff member and UTC time.
6. The order stores `completed_at_utc`/`completed_by` and transitions once to `completed`, creating exactly one status-history row and incrementing `status_version`.

A repeated or concurrent handover cannot complete the order twice: the second request finds a non-ready order or a used token and receives `409`. Completed, rejected and cancelled orders cannot be reopened.

## Realtime completion

The `completed` `OrderStateChanged` event is published only after the handover transaction commits, using the existing publisher and private channels. Its payload stays minimal (identifiers, status, version, change type and time) and never contains the pickup code, payment details or customer contact data. A failed broadcast is logged and swallowed; it cannot roll back an already-committed handover.

Pickup staff may subscribe to `private-branches.{branchId}.orders` in addition to managers, so the pickup queue refreshes live. Channel authorization is still checked against persisted memberships.

## Frontend routes

- `/orders/{orderId}` — customer tracking now includes the owner-only QR and formatted manual code, with loading, unavailable and used states.
- `/pickup/branches/{branchId}` — pickup-station queue, manual code entry, verified order summary, payment recording and handover confirmation.
- `/account` — pickup memberships link to the pickup station for that branch.
