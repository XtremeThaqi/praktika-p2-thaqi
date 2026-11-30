# Menu architecture — implemented Day 5

The six menu entities were persisted on Day 5. Day 6 adds authenticated branch management endpoints and a real React editor without changing the schema. The original specification (pages 5, 7 and 9) requires branch-specific menus, per-product selection limits, kitchen stations, declared ingredients/allergens, and historical price snapshots. It does not require repeated quantities of the same customization choice: selections use distinct choice IDs per unit. Item quantities belong to later order lines.

## Tables and relationships

Every table has a stable `id` primary key and nullable Laravel `created_at`/`updated_at` timestamps. Every named entity has `name VARCHAR(160)`, `slug VARCHAR(160)`, and `sort_order` (0–65535). Flags are non-null booleans, default true. All foreign keys restrict deletion; composite references also restrict parent ownership changes.

| Table / model | Additional columns | Ownership and unique keys |
| --- | --- | --- |
| `menu_categories` / `MenuCategory` | `branch_id`, nullable `description`, `is_active` | Branch has many categories; unique `(branch_id, slug)` and `(id, branch_id)` |
| `stations` / `Station` | `branch_id`, `is_active` | Branch has many stations; unique `(branch_id, slug)` and `(id, branch_id)` |
| `option_groups` / `OptionGroup` | `branch_id`, nullable `description`, `is_active` | Branch has many reusable groups; unique `(branch_id, slug)` and `(id, branch_id)` |
| `products` / `Product` | `branch_id`, `menu_category_id`, nullable `station_id`, `description`, `image_path VARCHAR(255)`, `ingredients`, `allergens`; `price_cents`, `prep_minutes`, `is_available` | Branch and category each have many products; optional station has many products; unique `(branch_id, slug)` and `(id, branch_id)` |
| `option_choices` / `OptionChoice` | `option_group_id`, signed `price_delta_cents`, `is_available` | Group has many choices; unique `(option_group_id, slug)` |
| `product_option_groups` / `ProductOptionGroup` | `branch_id`, `product_id`, `option_group_id`, `min_selections`, `max_selections`, `sort_order`, timestamps (no name/slug) | Product/group many-to-many; unique `(product_id, option_group_id)`; custom Eloquent pivot with its own ID |

`image_path`, ingredients and allergens prepare the explicitly required product information. Upload handling, rendering/fallbacks and management validation belong to Day 6. No image is generated or fetched by the seeder.

## Database integrity

Products reference `(menu_category_id, branch_id) → menu_categories(id, branch_id)` and nullable `(station_id, branch_id) → stations(id, branch_id)`. Assignments reference `(product_id, branch_id) → products(id, branch_id)` and `(option_group_id, branch_id) → option_groups(id, branch_id)`. Both assignment parents must therefore share the same branch. Supplying a valid ID from another branch, even within the same restaurant, fails at the database boundary. Reassigning an already-referenced parent to another branch also fails. A normal single-column foreign key would not provide this guarantee.

Checks enforce prices 0–1,000,000 cents, deltas −1,000,000–1,000,000 cents, preparation 0–240 minutes, sort order 0–65535, and `0 ≤ min_selections ≤ max_selections ≤ 20`. These are explicit application limits, not values specified by the PDF. A maximum of zero disables selections for an optional assignment. Required groups that lack enough available choices fail pricing; Day 6 should give managers an actionable validation error when publishing such a configuration.

Inline SQL in the six migrations provides identical range CHECK definitions on SQLite and MariaDB 10.4 (SQLite cannot add CHECK constraints with ALTER TABLE). MariaDB tables explicitly use InnoDB and utf8mb4. IDs match the existing bigint unsigned foreign keys on MariaDB and integer IDs on SQLite. Sorted indexes cover `(branch_id, sort_order, id)` for categories/groups/stations; `(branch_id, is_available, sort_order, id)` and `(menu_category_id, sort_order, id)` for products; `(option_group_id, sort_order, id)` for choices; `(product_id, sort_order, id)` for assignments. Composite foreign-key indexes support station/group associations. Eloquent child collections and pivot collections order by sort order then ID for stable ties.

`ValidatesMenuAttributes` validates model saves, including fractional/type rejection before integer casts can truncate values, lowercase slug shape, bounds and flags. Day 6 writes use validated model saves and request allowlists; assignment replacement uses validated pivot models in a transaction. Query-builder bulk writes bypass model events and must not be used for arbitrary menu payloads. Raw SQL integer coercion and string collation differ between engines; the supported model boundary normalizes this by requiring whole integers and lowercase ASCII slugs. Database ranges, uniqueness and tenant FKs remain enforced independently of model events. SQLite connections must retain foreign-key enforcement (the existing test configuration does).

## Pricing and selections

`MenuPrice::calculate(int $productId, array $choiceIds): int` reloads persisted product/category/groups/choices and returns euro cents for one hypothetical unit. Example: 800 + 150 + 80 = 1030. It accepts a list of positive integer IDs only; associative price payloads, strings, duplicate IDs, unknown/unassigned choices, unavailable products/categories/choices and invalid min/max selections fail with `ValidationException`. Inactive required groups fail; inactive optional groups may have zero selections. The result must be 0–2,147,483,647 cents. Signed modifiers are legitimate; a negative resulting price is not. No client total or unsaved Product instance can override prices.

This is a read-only architectural calculator, not an order quote reservation or authorization boundary. It does not check restaurant approval, branch hours/capacity or allocate a slot. Later order creation must authorize the branch, revalidate eligibility and prices within its write transaction, lock/version the relevant records, and obtain reconfirmation after price changes. There are no order snapshots or order endpoints today.

## Authorization and kitchen handoff

`MenuAccess::authorizeManagement($user, $resource)` reloads persisted entities and delegates to the existing `BranchPolicy::manage`. The Day 6 controller authorizes the persisted target Branch with that policy, scopes every nested ID to its branch/group, and rechecks active membership inside write transactions. Only administrators and active managers of that exact branch pass. Modified in-memory branch IDs do not grant access. Customers, kitchen/pickup staff and inactive managers fail with the existing 404 policy response. This grants no public read or kitchen permissions; those need explicit later policies.

Stations are optional on products; inactive stations retain their references. Day 6's assignment API must reject new assignments to inactive stations. Later item preparation records will reference stations independently so product edits cannot rewrite historical routing. No station dashboard, preparation transition or time estimator is implemented.

## Preservation and rollback

Disable categories/groups/stations with `is_active=false` and products/choices with `is_available=false`; IDs remain stable. Product availability is independent of approval and branch status. Future `order_items.product_id` and `order_item_options.option_choice_id` must use restricted FKs and store name/base-price/selected-name/delta snapshots. Historical totals must read those snapshots, never current menu prices. Future order/station references must also restrict deletion.

Migrations `2026_11_14_000001` through `000006` create categories, stations, groups, products, choices and assignments, respectively. They do not alter an existing table. Rollback drops these six tables in reverse dependency order and loses their menu contents; it does not delete foundation rows. It is not a data recovery mechanism. Rollback was reviewed, not executed against development. Later migrations must unwind their references first. Never reset `praktika_p2` to apply these migrations.

## Demo data

The complete local demonstration dataset is created through the dedicated local-only command:

```powershell
php artisan migrate
php artisan sofra:demo-seed
```

The command runs the foundation, menu and order demo seeders in that order. `php artisan db:seed --class=MenuDemoSeeder` remains available for the menu layer alone after the foundation rows exist, but it does not create the full order demonstration.

The menu seeder creates no restaurants, branches, users or credentials. It matches the approved fictional demo restaurants and their active branches. Across six active branches it ensures 6 categories, 6 stations, 36 products, 12 groups, 36 choices and 30 assignments. Products include pizza, traditional plates, pastries, burgers, coffee and sold-out examples; reusable groups demonstrate required/optional, free, positive and negative modifiers. All records are explicitly labeled Demo/fictional. Declared ingredients and allergens remain unset until supplied by a restaurant.

Each branch's menu graph is written in one transaction with a branch row lock. A branch is skipped only when its reserved `demo-menu-selection` category already belongs to a different owner; that protects genuine records and operator edits. Reruns add missing demo rows but never overwrite an existing product name, price or option assignment. Missing branches are skipped. The final specification's 30-product/five-business-type minimum is now satisfied by the demo command.

## Verification

Both SQLite and isolated MariaDB 10.4.32: 90 tests, 392 assertions, including all Day 1–4 tests. Integrity tests bypass model events to exercise actual composite FKs, unique keys, numeric CHECKs and restricted deletion. Seeder tests verify repeatability, preserved edits, reserved-name collisions and unchanged foundation rows. See the Day 5 progress report for migration and frontend checks.
