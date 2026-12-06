# Day 7 progress — Public restaurant menus

Date: November 15, 2026. Branch: `feat/day-07-public-menu`, created from the Day 6 menu-management branch. No schema migration was required: the Day 5 menu tables and Day 6 product image support are reused unchanged. The development database was not reset, refreshed or modified. The local PDF remains ignored.

## Delivered

- Unauthenticated, read-only `GET /api/public/branches` discovery and `GET /api/public/branches/{branch}/menu` endpoints. No public write routes exist; a POST to the menu path returns `405`. See the [public menu API contract](../api/public-menu.md).
- Public eligibility requires both an `approved` restaurant and an `active` branch. Pending, rejected and suspended restaurants and suspended branches return `404`, without confirming whether the branch exists.
- Discovery is paginated (default 12, maximum 24), searchable by restaurant, branch or city, and lists only branches with at least one serviceable available product in an active category. `%` and `_` are escaped as literal search characters.
- Menu output excludes inactive categories, categories left empty after filtering, unavailable products, unavailable choices, inactive option groups, groups with `max_selections = 0`, and groups with no available choices. A product is also hidden when a required group is inactive or has fewer available choices than its minimum. Discovery applies the same serviceability rule so its dish count does not advertise dishes the menu cannot show.
- Explicit customer-facing field allowlists. The API does not expose `image_path`, statuses, station, sort fields, timestamps, audit data or staff-only fields. All prices and modifiers are integer euro cents; the API reads persisted prices and never computes a client-submitted total.
- Ordered categories, products, assigned groups, choices and opening hours, using persisted sort rules. Restaurant, opening hours, categories, products, groups and choices are eager-loaded; the feature test asserts that menu query count stays constant when product count grows.
- Public React routes `/menu` and `/menu/:branchId` use a dedicated dark `PublicMenuLayout`, separate from the authenticated site chrome:
  - `/menu` — real published-branch discovery, debounced search, pagination, loading skeletons, empty state, error state and retry.
  - `/menu/:branchId` — restaurant hero, address and opening hours, desktop category sidebar, sticky mobile category pills, scroll spy, responsive product cards, real euro prices, and an accessible product dialog with ingredients, allergens, preparation time and customization groups.
  - Product media uses only a published `image_url`; when no image exists, a typographic letter treatment is shown rather than a stock or fabricated photograph.
- Public navigation was added to the shared header and footer, the home page now links to published menus, and `/account` links to public discovery. Existing authentication, management and menu-editing behavior is unchanged.
- A `font-display`, staggered rise animation and hidden-scrollbar utility were added to the shared stylesheet, with `prefers-reduced-motion` disabling the rise animation.

## Executed verification

- SQLite `php artisan test --compact`: **102 tests, 517 assertions passed**.
- Isolated MariaDB `praktika_p2_test`, `php vendor/bin/phpunit -c phpunit.mariadb.xml`: **102 tests, 517 assertions passed**.
- `php vendor/bin/pint --test`: passed.
- Frontend `npm run lint`: passed with no warnings. `npm run build`: TypeScript check and Vite production build passed.
- Real browser verification used Chromium at 1440×900 and 390×844. Because every development restaurant is currently `pending`, a snapshot of the development data was loaded into the isolated `praktika_p2_test` database and its demo restaurants were approved there only. The development `praktika_p2` database was not changed.
  - Main flow: **53/53 checks passed**. The browser used the real API (`/api/public/branches` and `/api/public/branches/4/menu`, both `200`), found four published menus, filtered by search, opened branch 4, rendered its three products and euro prices, opened and keyboard-dismissed the product dialog, verified focus trapping and focus restoration, checked the skip link, and exercised the error/retry, `404` and invalid-ID states. Expected anonymous-session `401` and simulated network-failure console messages were excluded; there were no page errors or unexpected console errors.
  - Multi-category flow: **16/16 checks passed**. The isolated snapshot has one category per branch, so one additional test-only `Drinks` category was added in `praktika_p2_test` around the existing Espresso product. Desktop sidebar and mobile pill navigation both scrolled to the second section, marked it current, and the scroll spy returned to the first section at the top.
  - State flow: **15/15 checks passed**. Before approval, discovery showed the empty state with zero menus, its no-match search state and no overflow, and `/menu/4` showed the unavailable state. After approval, discovery showed four menus and the branch showed three dishes. After marking branch 4's products unavailable in the isolated database, `/menu/4` showed the empty-menu state at 390px with no product cards and no overflow, and discovery removed branch 4 from its three remaining menus.
  - Across the three browser flows, **84/84 checks passed**.
  - At 390px, discovery, branch menu and open dialog all had `document.scrollWidth === innerWidth === 390`; the dialog fitted inside the viewport (16px side margins, 759px height). No horizontal overflow occurred.
  - After browser verification, `praktika_p2_test` was reset with `migrate:fresh` (test database only), the MariaDB suite was rerun, and the test-only category and approved-status fixture were removed.
- Development data check after verification: still three restaurants in `pending` status, four active branches, four categories and twelve available products. No development rows were approved or otherwise changed.

## Day 8 prerequisite corrections

Before opening the Day 7 PR, the inherited menu editor was updated to block React Router link and Back navigation when its form has unsaved changes, using the existing accessible confirmation dialog. Decimal euro parsing now normalizes whitespace before detecting a signed amount, including ` -0.50` and negative zero. Node's built-in TypeScript test runner covers the money parser; `npm test`, lint and production build passed after the changes. CI now runs the frontend unit tests as well.

## Known limitations and handoff

- The existing development demo data has no published opening hours and no product `image_path` values, so the live development UI shows "Opening hours are not listed" and typographic media fallbacks. Publishing images and hours through the existing manager tools will exercise those display paths; no fake images or hours were inserted.
- The public API returns a branch menu with an empty category list when the branch is eligible but has no published dishes; the UI shows an explicit empty-menu state. Discovery excludes such branches.
- Search, pagination, eligibility, ordering, field allowlists, filtering, branch isolation and constant query count are covered by feature tests. Browser verification covers the main discovery/menu/dialog flow, multi-category navigation and responsive layout.
- No cart, checkout, payment, ordering, kitchen workflow, notifications or WebSocket behavior was added. Public discovery remains display-only; later order work must snapshot names and prices rather than recomputing historical orders from mutable menu records.
- Uploaded image files and database writes remain non-atomic, as noted in Day 6. Public `image_url` values rely on the existing `storage:link` and configured `APP_URL`.
