# Pickup code, payment and handover API

All routes need a signed-in session.

## The customer's pickup code

`GET /api/orders/{order}/pickup-code`: only the customer who placed the order (`404` for anyone else).

```json
{ "data": { "order_id": 42, "status": "ready", "available": true, "used": false, "code": "ABCD1234EFGH5678JKMNPQRS", "message": null } }
```

- The code is 24 random characters, with no `I`, `L`, `O` or `U` so it's easy to read out. The QR code contains only this code: no name, order number or payment data.
- When typed in by hand, spaces, dashes and lowercase are accepted.
- The database stores only a hash of the code (and an encrypted copy for the customer). It's never logged or broadcast.
- Once the code is used, or the order is finished, `available` is `false`, `code` is `null` and `message` says why.

## Pickup counter

These need an active `pickup` membership on that branch, or a platform administrator. Everyone else gets `404`.

| Method | Path | Body | What it does |
| --- | --- | --- | --- |
| GET | `/api/pickup/branches/{branch}/orders` | | Up to 50 `ready` orders, earliest first, with customer name, items, total and payment status (no email or phone) |
| POST | `/api/pickup/branches/{branch}/verify` | `code` | Look up the order for a code. Changes nothing. Max 20 tries a minute. |
| POST | `/api/pickup/branches/{branch}/orders/{order}/payment` | | Record payment at the counter (only for a `ready` order; repeating it is harmless) |
| POST | `/api/pickup/branches/{branch}/orders/{order}/handover` | `code`, or `code_last4`; optional `record_payment` | Hand the order over. Max 20 tries a minute, shared with `verify`. |

`verify` errors: `404 pickup_code_invalid` (unknown code or another branch), `409 pickup_code_used`, `409 pickup_not_ready`.

## Handover

The handover happens in one database transaction with the order, code and payment locked. It only succeeds if:

1. the order is `ready` and belongs to this branch;
2. every item is completed and packaging is confirmed;
3. the code matches the order and hasn't been used. Instead of the full `code`, staff who picked the order from the ready list can send `code_last4`, the code's last 4 characters (same rate limit; never both);
4. the payment is recorded.

The code is then marked as used, and the order becomes `completed`, once. A second or simultaneous handover gets `409`, and a completed order can't be reopened. The "completed" update is broadcast after the transaction commits, without the code or payment details.

There's no online payment: customers pay at the counter.
