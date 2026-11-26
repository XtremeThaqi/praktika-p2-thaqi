# Branch reports API

`GET /api/manage/branches/{branch}/reports` returns branch-scoped order, payment, product and preparation analytics for a calendar period. Every value is derived from the existing orders, payments, order items and status-history tables; there is no analytics table, demo data or fabricated metric.

## Authorization

The route requires an authenticated Sanctum session. `BranchPolicy::viewReports` allows:

- a user with an active `manager` membership at the requested branch;
- a platform administrator.

Kitchen staff, pickup staff, customers, unauthenticated users and managers of another branch are denied. Unauthorized branch access uses the existing `404` denial convention so a foreign branch's existence is not disclosed. Unauthenticated requests receive `401`.

## Query parameters

| Parameter | Required | Format | Meaning |
| --- | --- | --- | --- |
| `from` | No | `YYYY-MM-DD` | First calendar day in the branch's configured timezone. |
| `to` | No | `YYYY-MM-DD` | Final calendar day, inclusive, in the branch timezone. |

Both dates are optional. When omitted, the range is the current branch calendar day and the six preceding days (seven days total). If only one date is supplied, the other defaults from that date: `from` defaults to six days before `to`, and `to` defaults to the current branch day.

Calendar days are interpreted in `branches.timezone` and converted to UTC:

- start boundary: `from` at `00:00:00` branch time, converted to UTC;
- end boundary: `to + 1 day` at `00:00:00` branch time, converted to UTC, used as an exclusive upper bound.

This makes `to` inclusive and remains correct across daylight-saving changes.

Invalid or malformed dates and reversed ranges return `422` with `errors.from` or `errors.to`.

## Response

```json
{
  "data": {
    "branch": {
      "id": 4,
      "name": "Qendra",
      "timezone": "Europe/Pristina"
    },
    "range": {
      "from": "2026-11-13",
      "to": "2026-11-19",
      "timezone": "Europe/Pristina",
      "from_utc": "2026-11-12T23:00:00+00:00",
      "to_exclusive_utc": "2026-11-19T23:00:00+00:00"
    },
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
      { "product_name": "Lemonade", "quantity": 14 },
      { "product_name": "House salad", "quantity": 9 }
    ]
  }
}
```

All money is returned as integer euro cents. `average_preparation_seconds` is `null` when no order in the period has both a preparation start and a ready transition. `top_products` contains at most five entries and may be empty.

No customer names, email addresses, phone numbers, pickup tokens, station assignments or other personal information are returned.

## Metric definitions and time basis

The selected period is always the pair of UTC boundaries described above. Each metric documents which persisted timestamp it uses.

### Orders

`summary.orders` counts every order whose `orders.created_at` falls in the period, regardless of final status. The same placement-date filter is used for cancelled and rejected counts and for product and preparation metrics.

### Collected revenue

`summary.collected_revenue_cents` sums `payments.amount_cents` for rows where:

- `payments.status = paid`;
- `payments.paid_at_utc` falls in the period;
- the joined order belongs to the requested branch;
- the order's final status is not `cancelled` or `rejected`.

Revenue is therefore based on the actual received payment and the time it was recorded, not on `orders.total_cents`. An order placed before the period but paid inside it contributes to revenue; an order placed inside the period but paid later does not. Unpaid, cancelled and rejected orders never contribute.

### Most ordered products

`top_products` aggregates `SUM(order_items.quantity)` over `order_items` joined to orders placed in the period. Cancelled and rejected orders are excluded. Grouping uses `order_items.product_name_snapshot`, so a later product rename does not rewrite historical sales. Results are ordered by quantity descending, then product-name snapshot ascending for stable ties, and limited to five.

### Average preparation time

`summary.average_preparation_seconds` is the database average of the elapsed seconds between:

- `orders.preparation_started_at_utc`;
- the first `order_status_history.changed_at_utc` row for that order where `to_status = ready`.

Only orders placed in the period, excluding cancelled and rejected orders, with a non-null preparation start and a ready transition at or after that start are included. The current status and `updated_at` are never used as substitutes. Duplicate ready rows cannot double-count an order because readiness is reduced to one `MIN(changed_at_utc)` per order.

### Late-ready orders

`summary.late_ready_orders` counts each eligible order once when the first ready transition is later than its confirmed `orders.estimated_ready_at_utc`. Orders without an estimated time are not late. The same branch, placement-date and cancelled/rejected filters apply. The metric is operational, not a revenue or sales figure.

### Cancelled and rejected

`summary.cancelled_orders` and `summary.rejected_orders` are separate counts of orders placed in the period whose final status is `cancelled` or `rejected`. They are never added to collected revenue or product quantity totals.

## Errors

| Status | Meaning |
| --- | --- |
| `401` | No authenticated session. |
| `404` | Branch not found or the user is not an active manager/platform administrator for it. |
| `422` | Malformed date, impossible calendar date, or `from` later than `to`. |

Example validation response:

```json
{
  "message": "The end date must be on or after the start date.",
  "errors": {
    "to": ["The end date must be on or after the start date."]
  }
}
```

## Frontend route

The manager page is `/manage/branches/{branchId}/reports`. It applies the same client-side date validation before calling this endpoint and formats cents with the shared Sofra euro utility.
