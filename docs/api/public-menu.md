# Public menu API — Day 7

The customer menu API is unauthenticated and read-only. It exposes only published, customer-facing restaurant menu data. There are no public create, update or delete routes. Both routes are under `/api`, are branch-specific, accept only `GET`, and use the standard JSON error envelope (`message`, and `errors` on validation failure).

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/public/branches` | Paginated discovery of published branches with available dishes |
| `GET` | `/api/public/branches/{branch}/menu` | One branch's complete published menu |

A branch is public only when its branch status is `active` and its restaurant status is `approved`. The menu route returns `404` for pending, rejected or suspended restaurants and for suspended branches, so unpublished branch IDs are not confirmed. No administrative fields, statuses, station assignments, audit data, storage paths or timestamps are returned.

## Discovery

`GET /api/public/branches` accepts:

| Parameter | Rules | Default |
| --- | --- | --- |
| `search` | Optional string, maximum 100 characters. Matches restaurant name, branch name, city, or the name of a dish the customer can order now (available, in an active category and not blocked by an unsatisfiable required choice). A branch with several matching dishes is listed once. `%` and `_` are treated literally. | None |
| `category` | Optional business category slug (lowercase letters, digits, hyphens; maximum 120). Only active categories match; an unknown or inactive slug returns no results rather than an error, so old links still load. | None |
| `city` | Optional string, maximum 120 characters. Exact match on the branch city. | None |
| `open_now` | Optional boolean (`1` or `0`). With `1`, only branches open at the time of the request, by their own opening hours read in their own timezone (overnight shifts included). Branches whose hours are not known are left out. | Off |
| `sort` | Optional: `name` (restaurant, then branch, then ID) or `dishes` (most available dishes first, then the `name` order). | `name` |
| `page` | Optional integer, at least 1. | 1 |
| `per_page` | Optional integer, 1–24. | 12 |

Only branches with at least one serviceable available product in an active category are listed. A product is serviceable when it is available, belongs to an active category, and every required customization group can be satisfied by its available choices. Filters combine with each other and with `search`. By default results are ordered by restaurant name, then branch name, then branch ID. The response is:

```json
{
  "data": [
    {
      "id": 4,
      "name": "Qendër",
      "slug": "qender",
      "address_line_1": "Rruga Demo 4",
      "city": "Lipjan",
      "restaurant": {
        "id": 3,
        "name": "Demo Furra Drita",
        "slug": "demo-furra-drita",
        "description": "A neighbourhood bakery with flaky pastries, butter croissants and coffee from early morning.",
        "business_category": { "slug": "bakery", "name": "Bakery" }
      },
      "available_products_count": 3,
      "cover_image_url": "http://127.0.0.1:8000/storage/menus/4/19/demo-cheese-pastry.jpg",
      "timezone": "Europe/Belgrade",
      "opening_hours": [
        { "weekday": 1, "opens_at": "00:00", "closes_at": "23:59", "closes_next_day": false }
      ],
      "open_now": true
    }
  ],
  "meta": {
    "current_page": 1,
    "last_page": 1,
    "total": 4,
    "filters": {
      "categories": [{ "slug": "bakery", "name": "Bakery", "count": 1 }],
      "cities": [{ "name": "Lipjan", "count": 4 }]
    }
  }
}
```

`available_products_count` counts serviceable products in active categories, matching the dishes the menu can return. Empty, inactive and unavailable branches are omitted from both `data` and `meta.total`. Invalid parameters return `422`.

`cover_image_url` is a photo for the branch's card: the image of its first orderable dish that has one, in menu order (category order, then dish order, then id). Unavailable dishes and inactive categories are skipped. It is an absolute URL like a product's `image_url`, and `null` when no orderable dish has a photo. It is read in the same query as the branch, so the number of queries does not grow with the page size.

`open_now` is `true` or `false` from the branch's saved hours at request time, and `null` when they cannot be known (no hours saved, or a timezone the server does not recognise). A shift covers its opening minute up to, not including, its closing minute; a same-day close of `23:59` lasts until midnight. `opening_hours` and `timezone` have the same shape as on the branch menu, so a client can show the same open or closed label. With `open_now=1` the open branches are found first, then paged, so `meta.total` and `last_page` count only open branches, and the `meta.filters` counts apply it too. The rules are shared with the frontend's `openingState` through `backend/tests/Fixtures/opening-hours-cases.json`, run by both test suites.

`restaurant.business_category` is `null` when the restaurant has no active category. `meta.filters` lists every active category and every city that has at least one discoverable branch, sorted by name. Each `count` is the number of branches that option would return under the other active filters (search, plus city for categories, or category for cities), so an option can show `0` but never disappears while it is selected.

## Branch menu

`GET /api/public/branches/{branch}/menu` returns `data.restaurant`, `data.branch` and `data.categories`.

- **Restaurant:** `id`, `name`, `slug`, `description`.
- **Branch:** `id`, `name`, `slug`, `address_line_1`, `address_line_2`, `city`, `postal_code`, `contact_phone`, `timezone`, `opening_hours`.
- **Opening hours:** `weekday` (1 = Monday), `opens_at`, `closes_at` (`HH:MM`), `closes_next_day`; ordered by weekday and opening time.
- **Category:** `id`, `name`, `slug`, `description`, `products`.
- **Product:** `id`, `name`, `slug`, `description`, `ingredients`, `allergens`, `price_cents`, `prep_minutes`, `image_url`, `groups`.
- **Option group:** `id`, `name`, `slug`, `description`, `min_selections`, `max_selections`, `choices`.
- **Choice:** `id`, `name`, `slug`, `price_delta_cents`.

Prices and choice modifiers are **integer euro cents**. The API never submits or accepts a client-calculated price. `image_url` is an absolute URL when a product image is published; it is `null` otherwise.

```json
{
  "data": {
    "restaurant": {
      "id": 3,
      "name": "Demo Furra Drita",
      "slug": "demo-furra-drita",
      "description": "A neighbourhood bakery with flaky pastries, butter croissants and coffee from early morning.",
      "branches": [
        { "id": 4, "name": "Qendër", "slug": "qender", "city": "Lipjan", "open_now": true }
      ]
    },
    "branch": {
      "id": 4,
      "name": "Qendër",
      "slug": "qender",
      "address_line_1": "Rruga Demo 4",
      "address_line_2": null,
      "city": "Lipjan",
      "postal_code": null,
      "contact_phone": null,
      "timezone": "Europe/Belgrade",
      "opening_hours": []
    },
    "categories": [
      {
        "id": 4,
        "name": "Menu",
        "slug": "demo-menu-selection",
        "description": "Made to order and ready for pickup at the counter.",
        "products": [
          {
            "id": 10,
            "name": "Cheese pastry",
            "slug": "demo-menu-item-0",
            "description": "Flaky layers of hand-stretched dough filled with salty white cheese, baked golden.",
            "ingredients": null,
            "allergens": null,
            "price_cents": 250,
            "prep_minutes": 10,
            "image_url": null,
            "is_available": true,
            "groups": [
              {
                "id": 7,
                "name": "Portion",
                "slug": "demo-menu-portion",
                "description": null,
                "min_selections": 1,
                "max_selections": 1,
                "choices": [
                  { "id": 19, "name": "Standard", "slug": "demo-choice-0", "price_delta_cents": 0 },
                  { "id": 20, "name": "Large", "slug": "demo-choice-1", "price_delta_cents": 200 }
                ]
              }
            ]
          }
        ]
      }
    ]
  }
}
```

## Restaurant branches

`restaurant.branches` lists the restaurant's branches a customer can switch between, sorted by name. These are the branches discovery would list (active, approved restaurant, at least one dish that can be ordered), plus the branch being viewed. Each has `id`, `name`, `slug`, `city` and `open_now` (`true`, `false`, or `null` when the hours are unknown, as on `GET /api/public/branches`). The menu page shows them as location links when there is more than one.

## Published-data filtering

The menu is built from persisted customer-facing records only:

- Inactive categories are omitted, with their products.
- Categories with no products are omitted. A category whose dishes are all sold out is still listed.
- Sold-out products stay on the menu in their usual place with `"is_available": false`, so customers can see them. The menu labels them "Sold out" and they cannot be opened or added to the cart. The cart quote and order placement still refuse them.
- Only available choices are returned.
- Inactive option groups, groups with `max_selections = 0`, and groups with no available choices are omitted.
- If a **required** group (`min_selections > 0`) is inactive or has fewer available choices than its minimum, the requirement cannot be satisfied, so the product is returned as sold out (`"is_available": false`). Optional groups never affect a product, including when they are inactive or have no available choices.

Search by dish name on `GET /api/public/branches` and `available_products_count` still match and count only dishes that can be ordered.

Category, product, assigned group, group choice and opening-hour order follows persisted `sort_order` (or weekday) and then ID. The controller eager-loads restaurant, opening hours, category products, assigned groups and choices, so menu query count does not grow with the number of products; the feature test asserts a constant query count.

## Frontend use

- `/menu` — published branch discovery with debounced search, loading skeletons, empty and error states, retry, and pagination.
- `/menu/:branchId` — restaurant hero, category navigation with scroll spy, responsive product cards, accessible product dialog, and explicit loading, empty, error and 404 states.

The public pages use a dedicated dark layout and the shared Sofra brand. Day 8 adds a client cart and the separate [read-only quote API](cart-quote.md); these GET routes remain display-only. Checkout, order placement, kitchen, payment and notification behavior remain later work.
