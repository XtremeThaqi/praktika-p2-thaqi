# Menu architecture

Each branch has its own menu. A menu is made of six tables:

| Table | What it holds |
| --- | --- |
| `menu_categories` | Sections of the menu, like "Pizza" or "Drinks". Can be hidden with `is_active`. |
| `products` | The dishes: name, description, photo, ingredients, allergens, price in cents, preparation minutes, category and an optional kitchen station. `is_available = false` shows a dish as sold out. |
| `stations` | Kitchen stations such as "Pizza oven" or "Grill". |
| `option_groups` | Reusable choices like "Portion" or "Extras". |
| `option_choices` | The choices in a group, each with a price change in cents (can be negative). |
| `product_option_groups` | Which groups a dish uses, with the minimum and maximum number of choices. |

## Keeping branches apart

Products, stations, option groups and their links all carry `branch_id`, and the foreign keys use `(id, branch_id)` pairs. So a dish can only use a category, station or option group from its own branch; the database refuses anything else, even within the same restaurant.

## Limits

The database also checks the values:

- prices 0 to 1,000,000 cents; choice price changes −1,000,000 to 1,000,000;
- preparation time 0 to 240 minutes;
- `0 ≤ min_selections ≤ max_selections ≤ 20`.

## Prices

The server always calculates the price from the database: the dish price plus the price changes of the chosen options (for example 800 + 150 + 80 = 1030 cents). It rejects unknown, duplicate or unavailable choices and a wrong number of choices. A price sent by the browser is never used.

## Who can edit

Only a platform administrator or an active manager of that branch can change its menu. Kitchen, pickup staff and customers can't.

## Nothing is deleted

Categories, groups and stations are switched off with `is_active`, and dishes and choices with `is_available`. Orders keep a copy of each dish's name and price, so old orders stay correct when the menu changes.

## Demo menu

`php artisan sofra:demo-seed` creates the demo menus: 36 dishes, 12 option groups and 12 stations across the six active demo branches, including some sold-out dishes. Running it again adds what's missing and never overwrites a manager's edits.
