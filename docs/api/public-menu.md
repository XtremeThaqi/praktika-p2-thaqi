# Public menu API

Anyone can use these, no account needed. They only read data; there are no public write routes.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/public/branches` | Find restaurants (the directory) |
| GET | `/api/public/branches/{branch}/menu` | One branch's menu |

A branch is public when it's `active`, its restaurant is `approved`, and it has at least one dish that can be ordered. Otherwise the menu returns `404`.

## Directory

`GET /api/public/branches` filters:

| Parameter | Meaning | Default |
| --- | --- | --- |
| `search` | Restaurant, branch, city, or a dish that can be ordered now (up to 100 characters) | none |
| `category` | Restaurant type slug, e.g. `pizzeria` | none |
| `city` | Exact city | none |
| `open_now` | `1`: only branches open right now, by their own hours and timezone | off |
| `sort` | `name` or `dishes` (most dishes first) | `name` |
| `page`, `per_page` | Paging, 1–24 per page | 1, 12 |

Each result:

```json
{
  "id": 4,
  "name": "Qendër",
  "slug": "qender",
  "address_line_1": "Rruga Demo 4",
  "city": "Lipjan",
  "restaurant": { "id": 3, "name": "Demo Furra Drita", "slug": "demo-furra-drita", "description": "…", "business_category": { "slug": "bakery", "name": "Bakery" } },
  "available_products_count": 5,
  "cover_image_url": "http://127.0.0.1:8000/storage/menus/4/19/demo-cheese-pastry.jpg",
  "timezone": "Europe/Belgrade",
  "opening_hours": [{ "weekday": 1, "opens_at": "06:00", "closes_at": "15:00", "closes_next_day": false }],
  "open_now": false
}
```

- `available_products_count` counts only dishes a customer can order.
- `cover_image_url` is the photo of the first orderable dish with a photo, in menu order, or `null`. It's read in the same query as the branch, so a bigger page doesn't mean more queries.
- `open_now` is `true` or `false` from the saved hours, or `null` if the hours aren't known. The frontend uses the same rules; both test suites run the shared cases in `backend/tests/Fixtures/opening-hours-cases.json`.
- `meta` has `current_page`, `last_page`, `total` and `filters`: every category and city with a count of how many branches it would show.

## Branch menu

`GET /api/public/branches/{branch}/menu` returns:

- `restaurant`: `id`, `name`, `slug`, `description`, and `branches` (the other branches you can switch to, with `open_now`);
- `branch`: name, address, city, phone, timezone and `opening_hours`;
- `categories`, each with its `products`: name, description, ingredients, allergens, `price_cents`, `prep_minutes`, `image_url`, `is_available` and option `groups` (with `min_selections`, `max_selections` and `choices` with `price_delta_cents`).

What's left out or marked:

- Hidden categories, empty categories and unavailable choices aren't shown.
- A sold-out dish stays on the menu with `"is_available": false`. So does a dish whose required option has no available choice. It can't be ordered.
- Prices are whole euro cents.
- The menu loads with a fixed number of queries, however many dishes it has.

To price a cart, see the [cart quote API](cart-quote.md).
