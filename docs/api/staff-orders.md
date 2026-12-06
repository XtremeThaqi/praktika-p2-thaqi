# Staff orders API (manager and kitchen)

All routes need a signed-in session. A platform administrator can use every route. Otherwise:

- **manager routes** need an active `manager` membership on that branch;
- **kitchen routes** need an active `kitchen` membership on that branch.

Anyone else gets `404`. A wrong status for the action returns `409` (for example accepting an order twice), and invalid input returns `422`.

## Manager

| Method | Path | Body | What it does |
| --- | --- | --- | --- |
| GET | `/api/manage/branches/{branch}/orders` | `status`, `page` | The branch's orders, 20 per page |
| GET | `/api/manage/branches/{branch}/orders/{order}` | | One order |
| POST | `…/orders/{order}/accept` | `estimated_ready_at` (in the future) | pending → accepted |
| POST | `…/orders/{order}/reject` | `reason` (8–500 characters) | pending → rejected |
| POST | `…/orders/{order}/cancel` | `reason` (8–500 characters) | accepted, preparing or ready → cancelled |
| PATCH | `…/orders/{order}/estimated-ready-at` | `estimated_ready_at`, `reason` | New ready time for an accepted or preparing order; the customer is notified |

Rejecting or cancelling an order frees its place in the pickup slot.

## Kitchen

| Method | Path | Body | What it does |
| --- | --- | --- | --- |
| GET | `/api/kitchen/branches/{branch}/orders` | `status`, `page` | Accepted, preparing and ready orders, earliest ready time first, 20 per page |
| GET | `/api/kitchen/branches/{branch}/orders/{order}` | | One order |
| POST | `…/orders/{order}/start` | | accepted → preparing |
| PATCH | `…/orders/{order}/items/{item}` | `status`: `in_progress` or `completed` | Progress of one item |
| POST | `…/orders/{order}/packaging` | | Confirm packaging (every item must be completed) |
| POST | `…/orders/{order}/ready` | | preparing → ready (items completed and packaging confirmed); the customer is notified |

A kitchen member assigned to a station only sees orders with items for that station, and can only update those items.

## Live updates

Every change is broadcast after it's saved, on the private channels `private-orders.{orderId}` (the customer), `private-branches.{branchId}.orders` (managers and pickup staff), `private-branches.{branchId}.kitchen` (kitchen) and `private-stations.{stationId}` (the stations involved). The payload only has IDs, the status, the version and the time: no names, pickup codes or payment details. Every status change also writes a row to the order's status history.
