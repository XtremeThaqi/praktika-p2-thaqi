# Menu management API — Day 6

All paths below begin with `/api/manage/branches/{branch}/menu` and require a Sanctum session. A platform administrator or an active manager of **that branch** may use them. Customers, visitors, kitchen/pickup staff, and inactive managers have no menu-management access. Nested IDs are resolved under the persisted branch or parent group; a manager's membership in another branch of the same restaurant grants nothing. Protected resources return 404 when outside the authorized branch. Validation failures return 422 JSON with `message` and `errors`; unauthenticated requests return 401.

| Resource | Methods and suffix | Purpose |
| --- | --- | --- |
| Categories | `GET, POST /categories`; `GET, PATCH /categories/{id}` | Branch categories and product counts |
| Products | `GET, POST /products`; `GET, PATCH /products/{id}` | Branch products, pricing, availability and metadata |
| Stations | `GET, POST /stations`; `GET, PATCH /stations/{id}` | Branch kitchen stations and product counts |
| Option groups | `GET, POST /option-groups`; `GET, PATCH /option-groups/{id}` | Reusable branch groups and choices |
| Choices | `POST /option-groups/{group}/choices`; `PATCH /option-groups/{group}/choices/{choice}` | Choice name, availability and signed price change |
| Assignments | `GET, PUT /products/{product}/groups` | Entire ordered set of group selection rules |
| Product image | `POST, DELETE /products/{product}/image` | Upload/replace or remove stored image |

`GET` collection responses are `{ "data": [...], "meta": { "current_page": 1, "last_page": 1, "total": 3 } }`, sorted by `sort_order`, then ID, 20 per page. Collections accept `page`, `search` (name), and `is_active` for categories/stations/groups. Products also accept `category_id` and `is_available`. Individual and mutation responses wrap one object in `data`; creation returns 201. The product object includes `category`, `station`, assigned `groups`, and `image_url`. Other fields retain their database names. No hard delete endpoint exists: use `is_active` or `is_available`.

Example product creation (JSON):

```json
{"name":"Margherita","slug":"margherita","menu_category_id":12,"station_id":4,"price_cents":800,"prep_minutes":15,"description":"Tomato and cheese","ingredients":"Dough, tomato, mozzarella","allergens":"Wheat, milk","is_available":true,"sort_order":0}
```

Prices and choice modifiers are **integer euro cents**. Product prices must be 0–1,000,000; modifiers may be -1,000,000 to 1,000,000. The frontend parses decimal euro strings without floating-point arithmetic. The backend never accepts a client-calculated final price. Product `branch_id`, `image_path`, and other unlisted fields are not writable. Slugs are lowercase and unique within their branch (within a group for choices). Category and station IDs must belong to the branch. An inactive station cannot be newly assigned; existing assignments remain when a station is deactivated. An inactive category makes its products unorderable through the Day 5 `MenuPrice` decision, without deleting or blocking profile edits.

Example full assignment replacement:

```json
{"groups":[{"id":9,"min_selections":1,"max_selections":1,"sort_order":0},{"id":10,"min_selections":0,"max_selections":4,"sort_order":1}]}
```

Groups must belong to the product branch, IDs must be distinct, limits are 0–20, and maximum must be at least minimum. An available product cannot gain a required group without enough available choices, nor keep one when its group or required choices are disabled. Choices are distinct IDs, not repeatable quantities. Assignments are replaced within one transaction; an empty list removes all assignments. The existing database composite foreign keys enforce the same branch at persistence level.

Upload an image as multipart form data using field `image`. JPEG, PNG and WebP are accepted up to 5 MB and 6000×6000 pixels; content and MIME are checked. The server generates a random filename under `storage/app/public/menus/{branch}/{product}/`. `php artisan storage:link` exposes it under `/storage/` on the configured `APP_URL`; uploaded media stays out of Git. The previous file is removed after a successful replacement, and a newly written file is removed if the database transaction fails. Removal clears `image_path` before deleting the old file. A storage deletion failure may leave an orphan; it does not expose an arbitrary path or undo the successful database change. Set a writable PHP `upload_tmp_dir` for multipart uploads, particularly with XAMPP on Windows.

Every successful change and image action records actor, branch, resource, action, timestamp and bounded safe before/after fields in `audit_logs` in the same database transaction. Descriptions, ingredients, allergens, image paths/binaries and credentials are excluded from snapshots. No-op updates do not create audit events. Category, group, choice, station, product and assignment mutation checks run server-side; the frontend is not an authorization boundary. Public menu discovery and ordering are outside Day 6.
