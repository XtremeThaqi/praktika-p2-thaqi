# Cart quote API — Day 8

`POST /api/public/branches/{branch}/cart/quote` checks a guest cart against persisted menu data. It is read-only, rate limited to 30 requests per minute, and never creates an order, slot or payment. The JSON request is limited to 16 KiB and 1–20 lines. A line accepts only `id`, `product_id`, `choice_ids`, `quantity`, and optional `note`.

```json
{"lines":[{"id":"line_1","product_id":10,"choice_ids":[19,20],"quantity":2,"note":""}]}
```

`id` is a unique 1–64 character ASCII letter/digit/underscore/hyphen identifier. Product and choice IDs must be positive JSON integers; choices are distinct and limited to 60 per line. Quantity is a JSON integer from 1 to 20. Notes are limited to 500 characters. Unknown fields and client prices are rejected with `422`. The endpoint does not trust the displayed cart snapshot.

On success, `data` contains the branch name, `valid`, `subtotal_cents`, and ordered `lines`. Each line echoes its ID and quantity and reports `valid`, a customer-facing `reason` when invalid, current product name/image, selected choice names and modifiers, `unit_price_cents`, and `line_total_cents`. An invalid line has null monetary fields. If any line is invalid, the entire quote's `subtotal_cents` is null. Prices are integer euro cents from the database, multiplied by validated quantities. Totals over 2,147,483,647 cents are invalid.

```json
{"data":{"branch":{"id":4,"name":"Qendër","restaurant_name":"Demo Furra Drita"},"lines":[{"id":"line_1","product_id":10,"quantity":2,"valid":true,"reason":null,"name":"Demo Cheese pastry","image_url":null,"choices":[{"id":19,"name":"Standard","price_delta_cents":0}],"unit_price_cents":250,"line_total_cents":500}],"valid":true,"subtotal_cents":500}}
```

An unpublished restaurant or suspended branch returns `404`. A branch with pickup ordering disabled returns `409`. Unknown and cross-branch products, unavailable products/categories/choices, changed option limits and invalid configurations are reported on their respective lines without exposing manager-only data. Products and their option relationships are loaded in one batched query. The caller's note is validated but neither returned nor stored.

The quote is current at the time of calculation, not a price guarantee. Future order placement must recheck eligibility, choices, prices and capacity inside its own transaction.
