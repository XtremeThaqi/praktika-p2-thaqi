# Sofra — Restaurant Food Ordering Platform

Sofra is a restaurant pickup ordering platform for Project 02 of the Shkolla Digjitale Lipjan professional internship. Customers find a restaurant, choose a branch, order from its menu, pick an ASAP or scheduled pickup time, follow the order live and collect it with a one-time QR or manual code, paying at the counter. Branch staff work from separate manager, kitchen and pickup screens; managers also have a branch overview, menu, staff, hours and reports. Platform administrators approve restaurants and manage restaurant types, user accounts and a platform overview. Every feature in the specification is merged to `main`; what is done is tracked in [requirements status](docs/requirements-status.md), and the 18 test scenarios in the [acceptance-test matrix](docs/acceptance-test-matrix.md).

## Screenshots

All screenshots use the fictional demo data from `php artisan sofra:demo-seed` (`Demo …` restaurants, `@demo.sofra.invalid` accounts). They were retaken on 6 December 2026 from a freshly rebuilt demo database, at 1280 px wide, one at 390 px. The one late order is the seeded overdue example; the food photos are the CC0 demo photos listed in `backend/database/seeders/assets/demo-photos/CREDITS.md`.

| | |
| --- | --- |
| ![Home page with restaurant search and a featured dish with its photo](docs/screenshots/home.png) **Home**: search and a featured dish with a photo | ![Restaurant discovery with category, city and open-now filters](docs/screenshots/discovery.png) **Discovery**: filters by type, city and opening hours |
| ![Demo Pizzeria Ardhi menu with dish photos, descriptions and the branch switcher](docs/screenshots/menu.png) **Menu**: dish photos and descriptions, branch switcher, opening hours | ![Cart with two dishes, pay at the counter and a pickup time choice](docs/screenshots/cart.png) **Cart**: server-priced total, ASAP or a set time, pay at pickup |
| ![Order tracking showing Preparing, the timeline and the ready time](docs/screenshots/tracking.png) **Tracking**: status first, ready time, hidden pickup code | ![The same tracking page on a 390 px phone screen](docs/screenshots/tracking-mobile.png) **Tracking on a phone** (390 px) |
| ![Kitchen cards with large order numbers, one late order and live updates connected](docs/screenshots/kitchen.png) **Kitchen**: earliest deadline first, "Late by" once, one next step per order | ![Pickup counter with the code field first and ready orders below](docs/screenshots/pickup.png) **Pickup counter**: code field first, ready orders below, payment before handover |
| ![Branch overview with waiting, kitchen, ready, late and collected counts](docs/screenshots/manager-overview.png) **Manager overview** (Përmbledhja): what needs attention now | ![Branch staff screen with the add-by-email form and the people with access](docs/screenshots/staff.png) **Staff**: add by email, roles and stations, audited |
| ![Platform overview with counts for restaurants, branches, orders, accounts and types](docs/screenshots/admin-overview.png) **Admin overview**: counts, each linking to its screen | |

## Stack and structure

- `backend/` — Laravel 12 API (PHP 8.2+)
- `frontend/` — React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router
- `docs/` — progress, setup notes, [final acceptance report](docs/final-acceptance-report.md), [presentation outline](docs/final-presentation-outline.md), and [database design](docs/database/schema-design.md)
- `.github/workflows/` — backend and frontend checks
- MySQL/MariaDB — separate local database named `praktika_p2`

The final product specification is kept locally in `docs/Projekti-02-Platforma-e-porosive-ne-restorante.pdf`; the PDF is excluded from Git. The product deadline is December 6, 2026 at 23:59 Europe/Pristina.

## Prerequisites

- PHP 8.2 or newer with `pdo_mysql`, `pdo_sqlite`, `mbstring`, `openssl`, and `zip`
- Composer 2
- Node.js 22 and npm 10 or newer
- MySQL 8 or MariaDB 10.4+ (XAMPP is suitable on Windows)

## Local setup

Start MySQL in the XAMPP Control Panel. Create an independent database named `praktika_p2` in phpMyAdmin or with:

```sql
CREATE DATABASE praktika_p2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

From the repository root in PowerShell:

```powershell
cd backend
composer install
Copy-Item .env.example .env
php artisan key:generate
```

Set `DB_USERNAME` and `DB_PASSWORD` in `backend/.env` for your local MySQL account. The example assumes the common XAMPP development account (`root` with an empty password); use your own local credentials if different. Keep `DB_DATABASE=praktika_p2`, `SANCTUM_STATEFUL_DOMAINS=127.0.0.1:5173,localhost:5173`, and `FRONTEND_ORIGINS=http://127.0.0.1:5173,http://localhost:5173`. Then run:

```powershell
php artisan migrate
php artisan migrate:status
php artisan storage:link
php artisan serve --host=127.0.0.1 --port=8000
```

In another PowerShell terminal:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173`. Register or sign in through the React UI. Use the same `127.0.0.1` hostname on both ports. The home page requests the health API; this only reports API availability. Use `php artisan migrate:status` for database connectivity.

An administrator (the demo's `admin@demo.sofra.invalid`, or one created through `php artisan sofra:admin-create`) can open `/admin/restaurants` to create and review restaurants, approve or suspend them, and add branches. A user with an active manager membership can open an assigned branch from `/account` to update its profile, opening hours, pickup settings, and menu. The menu route is `/manage/branches/{id}/menu`. A manager can open `/manage/branches/{id}/reports` for branch-scoped order, revenue, product and preparation analytics over an inclusive date range in the branch timezone. Anyone can browse published menus at `/menu` and open a branch menu at `/menu/{id}` without an account. A user with an active kitchen membership can open `/kitchen/branches/{id}/orders`; a pickup membership opens `/pickup/branches/{id}` to verify the customer's QR/manual code, record payment and confirm handover. See the [management API contract](docs/api/restaurant-management.md), [menu API contract](docs/api/menu-management.md), [public menu API contract](docs/api/public-menu.md), [pickup/payment/handover API contract](docs/api/pickup-handover.md), [branch reports API contract](docs/api/branch-reports.md), [Day 17 security review](docs/security-review.md), and [design system](docs/design-system.md).

Product image uploads require a writable PHP `upload_tmp_dir`. On XAMPP Windows, check that the configured directory exists and the PHP process can write to it. If uploads report a temporary-file warning, set this in the PHP configuration used by the server and restart PHP; `php -i` shows the active value. Keep `backend/storage/app/public` writable and run `php artisan storage:link` once to display uploaded images. Never commit the uploaded files.

## Fictional demonstration data

The normal setup above creates the schema but no demonstration restaurants, menus or orders. For a local demonstration, run the dedicated local-only command from `backend/`:

```powershell
php artisan sofra:demo-seed
```

It requires `APP_ENV=local` and refuses to run in testing, staging or production. It creates or completes the fictional records without deleting existing work and is safe to rerun. The complete local sequence is:

```powershell
cd backend
composer install
Copy-Item .env.example .env
php artisan key:generate
# Configure DB_DATABASE, DB_USERNAME, DB_PASSWORD and the Reverb/Frontend values in .env.
php artisan migrate
php artisan sofra:demo-seed
php artisan sofra:demo-passwords
```

The demo seed creates six fictional accounts, the platform administrator included, all with no usable password. `sofra:demo-passwords` asks once for a local password and sets it on all six. For a real administrator outside the demo, `php artisan sofra:admin-create` asks for the email, name and password interactively. Neither command writes credentials to the repository or the seeders. Do not use a real password for demo accounts.

The demo dataset contains only fictional records marked in the database:

- Six business categories and five approved restaurants: Demo Pizzeria Ardhi (two branches), Demo Kuzhina Lisi, Demo Furra Drita, Demo Laboratori i Shpejtë and Demo Kafe Panorama.
- Seven branches, including one intentionally suspended branch for the closed-branch edge case. Six are in Lipjan; Demo Pizzeria Ardhi's Stacion branch is in Prishtinë, so the directory's city filter has a choice to show.
- Varied, fictional opening hours (Europe/Belgrade) and pickup settings, so "Open now" changes the directory through the day:

  | Branch | Hours |
  | --- | --- |
  | Demo Furra Drita (bakery) | Mon–Sat 06:00–15:00, Sun 07:00–13:00 |
  | Demo Kafe Panorama, Qendër (cafe) | Mon–Fri 07:30–19:00, Sat–Sun 09:00–19:00 |
  | Demo Laboratori i Shpejtë (fast food) | Every day 10:00–01:00 (past midnight) |
  | Demo Pizzeria Ardhi, Qendër | Every day 11:00–23:00 |
  | Demo Pizzeria Ardhi, Stacion (Prishtinë) | Every day 12:00–22:00 |
  | Demo Kuzhina Lisi (traditional) | Mon–Sat 12:00–22:00, closed Sunday |

  On a weekday at 10:00 three branches are open, at 15:00 five, at 21:00 four, and after 23:00 only the fast-food branch. Scheduled demo orders always use slots inside the branch's hours. Hours a manager has edited are kept when the demo is seeded again.
- 36 persisted products on a menu called "Menu", 12 option groups (Portion and Extras) with required and optional choices, and 12 preparation stations that fit each kitchen: Pizza oven; Grill, Stove and Salads; Bakery and Coffee bar; Grill, Fryer and Drinks; Coffee bar and Pastry counter. Six products are deliberately unavailable/sold out.
- Six fictional `.invalid` accounts (one platform administrator, three staff, two customers), 14 staff memberships across the restaurants, and 18 persisted demonstration orders covering pending, accepted, preparing, ready, completed, cancelled, rejected, immediate, scheduled and overdue preparation.
- Real edge-case records for a closed branch, a fully reserved pickup slot and consumed pickup codes.

The six fictional accounts are:

| Email | Demonstration role |
| --- | --- |
| `admin@demo.sofra.invalid` | Platform administrator: platform overview (`/admin/overview`), restaurants and approvals, restaurant types and user accounts |
| `manager@demo.sofra.invalid` | Branch manager of Demo Pizzeria Ardhi, Qendër: overview at `/manage/branches/1/overview` |
| `kitchen@demo.sofra.invalid` | Kitchen staff |
| `pickup@demo.sofra.invalid` | Pickup staff |
| `customer-one@demo.sofra.invalid` | Customer |
| `customer-two@demo.sofra.invalid` | Customer |

Order times are relative to the moment you seed, not fixed dates: ASAP orders are due 15–35 minutes later, scheduled orders use slots 60–180 minutes later, and the overdue example's deadline passed 10 minutes before. For a demonstration, rebuild shortly beforehand (`php artisan migrate:fresh` on the demo database only, then `sofra:demo-seed` and `sofra:demo-passwords`) so that "late", "ready" and scheduled orders look as intended; within about 45 minutes the ASAP orders still in the kitchen pass their ready times and show as late too. All order fixtures use the real application models and the `OrderWorkflow` transitions. Timestamps for one preparing order are moved into the past after its valid transitions so the kitchen queue has an honest overdue example. Stable `sofra-demo-order-*` idempotency keys prevent a rerun from creating another order or consuming another pickup token.

The full three-device script is in the [demo runbook](docs/demo-runbook.md). During the Day 21 single-machine rehearsal, T17 passed while T07 and T10 failed. Subsequent Day 24 browser verification passed T07 and T10, and the physical three-device demonstration was completed on 2026-12-02. No video recording was saved. See the [final acceptance report](docs/final-acceptance-report.md).

Every demo restaurant and dish has a short fictional description. Dishes have ordinary names ("Margherita", "Cheese pastry"); restaurant names keep the `Demo` prefix, and the footer on every page says the data is demo data, so it stays labelled as simulated. Most available demo dishes have a food photo. The 12 CC0 photos from Wikimedia Commons are committed in `backend/database/seeders/assets/demo-photos/` (sources and authors in its `CREDITS.md`); `sofra:demo-seed` copies them to the public disk and sets `image_path`, so they come back after every rebuild. Run `php artisan storage:link` once so they display. A photo a manager uploaded is never replaced.

`php artisan db:seed` still runs only the small foundation seeder for schema/database tests. It is not the complete demonstration dataset; use `sofra:demo-seed` for the demo.

## Environment and security

`backend/.env.example` defines MySQL, `FRONTEND_ORIGINS`, `SANCTUM_STATEFUL_DOMAINS`, session settings, and the Reverb server/application variables: `BROADCAST_CONNECTION`, `REVERB_APP_ID`, `REVERB_APP_KEY`, `REVERB_APP_SECRET`, `REVERB_HOST`, `REVERB_PORT`, `REVERB_SCHEME`, `REVERB_SERVER_HOST`, and `REVERB_SERVER_PORT`. `frontend/.env.example` defines `VITE_API_BASE_URL` plus `VITE_REVERB_APP_KEY`, `VITE_REVERB_HOST`, `VITE_REVERB_PORT`, and `VITE_REVERB_SCHEME`. The browser uses credentialed session cookies and Sanctum's CSRF cookie; no bearer token is stored in browser storage. Both `.env` files are excluded from Git. The checked-in values are local placeholders only; use separate credentials for shared environments. For HTTPS production, set `APP_ENV=production`, `APP_DEBUG=false`, `APP_URL=https://...`, the exact HTTPS frontend origin/stateful domain, `SESSION_SECURE_COOKIE=true`, and matching secure Reverb settings. See [authentication and authorization](docs/authentication.md) for API contracts and roles.

### Local realtime startup

Use three terminals after copying the example environment files and running the normal Laravel migrations:

```powershell
# Terminal 1: Laravel API
cd backend
php artisan serve --host=127.0.0.1 --port=8000

# Terminal 2: Reverb WebSocket server
cd backend
php artisan reverb:start --host=127.0.0.1 --port=8080

# Terminal 3: React development server
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

The local placeholders in both `.env.example` files must agree on the Reverb key, host, port and HTTP scheme. Order events (`OrderStateChanged`) use `ShouldBroadcastNow`, so they reach customers and staff without a queue. **Refresh order** / **Refresh queue** remain available, and the API projection stays authoritative.

### Queue worker

Customer notifications ("Ready for pickup", "Pickup time changed") are saved first and then pushed to the customer's bell by a queued broadcast job. Locally, `QUEUE_CONNECTION=sync` (the value in `backend/.env.example`) runs that job inside the request, so no worker is needed. In production, set `QUEUE_CONNECTION=database` (or `redis`) and keep a worker running under a process supervisor, next to Reverb:

```powershell
cd backend
php artisan queue:work
```

After each deploy, run `php artisan queue:restart` and `php artisan reverb:restart`. If the worker is down, orders and order events still work and the notification is still saved; only its instant push waits in the queue until the worker starts. What must run, the configuration and what happens when a process is down are in the [deployment notes](docs/deployment-notes.md).

## Verification

```powershell
cd backend
php artisan test
php vendor/bin/phpunit -c phpunit.mariadb.xml
```

```powershell
cd frontend
npm test
npm run lint
npm run build
node tests/customer-regression.mjs
```

CI runs the Laravel suite with SQLite and MariaDB 10.4 plus frontend lint/build on every pull request. For an isolated **local test database**, create `praktika_p2_test` and run `php vendor/bin/phpunit -c phpunit.mariadb.xml` from `backend/`. Before Laravel's database test traits run, the test guard allows only in-memory SQLite or local `praktika_p2_test`; database URLs and read/write connection overrides are rejected. Never run `migrate:fresh` on `praktika_p2`. `node tests/customer-regression.mjs` is a Playwright check of the customer, manager and admin screens against mocked API responses; it needs the Vite dev server running.

The [acceptance-test matrix](docs/acceptance-test-matrix.md) maps all 18 PDF scenarios (T01-T18) to backend/frontend tests, environments and remaining manual checks. Day 18 results, including the MariaDB concurrency run, are recorded in the [Day 18 report](docs/day-18-progress.md). Day 21 live results, blockers and the final recommendation are in the [final acceptance report](docs/final-acceptance-report.md).

The [ER diagram](docs/database/er-diagram.md) covers the planned platform, while [schema design](docs/database/schema-design.md) distinguishes the Day 2 tables from later migrations. New schema tests cover relationships, unique constraints, foreign keys, deletion restrictions, and repeatable seeding.

## Git workflow and status

Work is developed on a `feat/...` or `docs/...` branch and merged into `main` through a pull request with a merge commit, after CI passes. Keep unrelated changes and secrets out of commits.

**Current status (6 December 2026, `main`):**

- Backend, SQLite: **318 passed, 5 skipped** (the MariaDB-only tests), 2,704 assertions.
- Backend, MariaDB (`praktika_p2_test`): **318 passed, 0 skipped**, 2,752 assertions.
- Frontend: **154 unit tests passed**; lint 0 warnings and 0 errors; TypeScript and production build pass (main bundle 487.88 kB, gzip 147.43 kB, no size warning); the Playwright regression check passes 133 of 133.
- All 18 PDF scenarios (T01-T18) pass; the evidence for each is in the [acceptance-test matrix](docs/acceptance-test-matrix.md). The physical three-device demonstration was completed on 2 December 2026.
- `php vendor/bin/pint --test` passes. The remaining formatting differences were fixed in #40 (formatting only, no behaviour change).
