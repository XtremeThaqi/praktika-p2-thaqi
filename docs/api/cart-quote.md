# Cart quote API

`POST /api/public/branches/{branch}/cart/quote`

Anyone can call it, signed in or not (up to 30 requests a minute). It checks a cart against the real menu and returns the current prices. It doesn't create an order or reserve anything.

## Request

1 to 20 lines. Each line has a client `id`, `product_id`, `choice_ids`, `quantity` (1–20) and an optional `note` (up to 500 characters). Prices sent by the client are rejected.

```json
{"lines":[{"id":"line_1","product_id":10,"choice_ids":[19,20],"quantity":2,"note":""}]}
```

## Response

Each line says whether it's `valid`. A valid line has the dish name, photo, chosen options, `unit_price_cents` and `line_total_cents`; an invalid one has a `reason` the customer can read. `subtotal_cents` is `null` if any line is invalid.

```json
{"data":{"branch":{"id":4,"name":"Qendër","restaurant_name":"Demo Furra Drita"},"lines":[{"id":"line_1","product_id":10,"quantity":2,"valid":true,"reason":null,"name":"Cheese pastry","image_url":null,"choices":[{"id":19,"name":"Standard","price_delta_cents":0}],"unit_price_cents":250,"line_total_cents":500}],"valid":true,"subtotal_cents":500}}
```

## Errors

- `404`: the restaurant isn't approved or the branch is suspended.
- `409`: the branch has pickup ordering switched off.
- `422`: the request itself is invalid.

The quote shows today's prices; placing the order checks everything again.
