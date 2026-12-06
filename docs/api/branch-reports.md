# Branch reports API

`GET /api/manage/branches/{branch}/reports?from=YYYY-MM-DD&to=YYYY-MM-DD`

Who can call it: an active manager of that branch, or a platform administrator. Anyone else gets `404`, and no session gets `401`. The manager's screen is `/manage/branches/{id}/reports`.

## Dates

- Both dates are optional. Without them, the report covers today and the six days before (7 days).
- The days are read in the branch's timezone, and `to` is included.
- A bad date, or `from` after `to`, returns `422`.

## Response

```json
{
  "data": {
    "branch": { "id": 4, "name": "Qendra", "timezone": "Europe/Belgrade" },
    "range": { "from": "2026-11-13", "to": "2026-11-19", "timezone": "Europe/Belgrade", "from_utc": "2026-11-12T23:00:00+00:00", "to_exclusive_utc": "2026-11-19T23:00:00+00:00" },
    "summary": {
      "orders": 42,
      "collected_revenue_cents": 28650,
      "average_preparation_seconds": 1140,
      "late_ready_orders": 3,
      "cancelled_orders": 2,
      "rejected_orders": 1
    },
    "top_products": [
      { "product_name": "Grilled plate", "quantity": 18 },
      { "product_name": "Lemonade", "quantity": 14 }
    ]
  }
}
```

## What each number means

| Field | How it's counted |
| --- | --- |
| `orders` | Orders placed in the period, whatever happened to them |
| `collected_revenue_cents` | Payments actually recorded as paid in the period, leaving out cancelled and rejected orders. It's based on the payment time, not on when the order was placed. |
| `top_products` | Up to five dishes by quantity ordered, leaving out cancelled and rejected orders. Uses the dish name saved on the order, so renaming a dish later doesn't change old sales. |
| `average_preparation_seconds` | Average time from "start preparing" to "ready". `null` if no order has both. |
| `late_ready_orders` | Orders that became ready after their estimated ready time |
| `cancelled_orders`, `rejected_orders` | Orders placed in the period that ended that way |

Everything comes from the real orders, payments and status history; nothing is made up. No customer names, emails, phone numbers or pickup codes are returned.
