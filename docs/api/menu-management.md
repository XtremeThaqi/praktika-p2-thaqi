# Menu management API

Every path starts with `/api/manage/branches/{branch}/menu` and needs a signed-in session. Only a platform administrator or an active manager of **that branch** can use it. For anyone else the branch and its items don't exist (`404`). Invalid input returns `422`, and no session returns `401`.

| What | Method and path | Notes |
| --- | --- | --- |
| Categories | `GET`, `POST /categories`; `GET`, `PATCH /categories/{id}` | With a dish count |
| Dishes | `GET`, `POST /products`; `GET`, `PATCH /products/{id}` | Filter by `category_id` and `is_available` |
| Stations | `GET`, `POST /stations`; `GET`, `PATCH /stations/{id}` | Kitchen stations |
| Option groups | `GET`, `POST /option-groups`; `GET`, `PATCH /option-groups/{id}` | With their choices |
| Choices | `POST /option-groups/{group}/choices`; `PATCH /option-groups/{group}/choices/{choice}` | Name, availability and price change |
| Dish options | `GET`, `PUT /products/{product}/groups` | Replaces the whole list of groups on a dish |
| Dish photo | `POST`, `DELETE /products/{product}/image` | Upload, replace or remove |

Lists return 20 items per page, in menu order, and accept `page` and `search`. Nothing is ever deleted: hide things with `is_active` or `is_available`.

## Creating a dish

```json
{"name":"Margherita","slug":"margherita","menu_category_id":12,"station_id":4,"price_cents":800,"prep_minutes":15,"description":"Tomato and cheese","ingredients":"Dough, tomato, mozzarella","allergens":"Wheat, milk","is_available":true,"sort_order":0}
```

- Prices are whole euro cents (0–1,000,000). A choice can change the price by −1,000,000 to 1,000,000.
- The category and station must belong to the same branch, and an inactive station can't be chosen.
- Slugs are lowercase and unique within the branch.

## Options on a dish

```json
{"groups":[{"id":9,"min_selections":1,"max_selections":1,"sort_order":0},{"id":10,"min_selections":0,"max_selections":4,"sort_order":1}]}
```

The groups must be from the same branch, and the limits are 0–20 with the maximum at least the minimum. A dish that's on sale can't have a required group without enough available choices. An empty list removes all groups.

## Photos

Send the photo as multipart form data in the field `image`: JPEG, PNG or WebP, up to 5 MB and 6000×6000 px. The server checks the file, gives it a random name under `storage/app/public/menus/{branch}/{product}/` and deletes the old photo. Run `php artisan storage:link` once so photos are served under `/storage/`.

Every change is saved in the audit log with who made it.
