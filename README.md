# Sofra — Restaurant Food Ordering Platform

Sofra is a restaurant pickup ordering platform for Project 02 of the Shkolla Digjitale Lipjan professional internship. Day 20 completed the fictional demonstration dataset, repeatable local setup and a three-device demonstration runbook. Day 21 is the final acceptance rehearsal on `feat/final-acceptance`. The staff-side workflow is delivered: branch-scoped management, kitchen and pickup queues, customer tracking with a one-time QR/manual pickup code, payment recording at pickup, atomic handover completion, and private Laravel Reverb events backed by authoritative API projections. Two Day 21 blockers were recorded in the [final acceptance report](docs/final-acceptance-report.md): the cart stopped at quote review with no checkout/order-submission UI, and the physical three-device demonstration was pending. Checkout was subsequently implemented and browser-verified, and the private-channel authorization and reconnect guards are now in place. T07 and T10 pass browser verification; the physical three-device demonstration was completed on 2026-12-02 across three devices; no video recording was saved. The automated suites pass. The current recommendation is **READY FOR SUBMISSION — documented Pint baseline accepted as a reviewed exception.**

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
- 36 persisted products, 12 option groups and required/optional choices. Six products are deliberately unavailable/sold out.
- Six fictional `.invalid` accounts (one platform administrator, three staff, two customers), 14 staff memberships across the restaurants, and 18 persisted demonstration orders covering pending, accepted, preparing, ready, completed, cancelled, rejected, immediate, scheduled and overdue preparation.
- Real edge-case records for a closed branch, a fully reserved pickup slot and consumed pickup codes.

The six fictional accounts are:

| Email | Demonstration role |
| --- | --- |
| `admin@demo.sofra.invalid` | Platform administrator: restaurants, branches and approvals at `/admin/restaurants` |
| `manager@demo.sofra.invalid` | Branch manager |
| `kitchen@demo.sofra.invalid` | Kitchen staff |
| `pickup@demo.sofra.invalid` | Pickup staff |
| `customer-one@demo.sofra.invalid` | Customer |
| `customer-two@demo.sofra.invalid` | Customer |

All order fixtures use the real application models and the `OrderWorkflow` transitions. Timestamps for one preparing order are moved into the past after its valid transitions so the kitchen queue has an honest overdue example. Stable `sofra-demo-order-*` idempotency keys prevent a rerun from creating another order or consuming another pickup token.

The full three-device script is in the [demo runbook](docs/demo-runbook.md). During the Day 21 single-machine rehearsal, T17 passed while T07 and T10 failed. Subsequent Day 24 browser verification passed T07 and T10, and the physical three-device demonstration was completed on 2026-12-02. No video recording was saved. See the [final acceptance report](docs/final-acceptance-report.md).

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

The local placeholders in both `.env.example` files must agree on the Reverb key, host, port and HTTP scheme. This implementation uses `ShouldBroadcastNow` and `QUEUE_CONNECTION=sync`, so a queue worker is not required for these order events. The Day 21 browser rehearsal found that the order pages showed “Live updates: Connected” while the private-channel auth request was rejected; the root cause was a malformed doubled authorizer URL, fixed on Day 24 with a relative path. The private channel now authorizes and the Day 24 browser run received `.OrderStateChanged` and updated the customer without a reload. **Refresh order** / **Refresh queue** remain available, and the API projection stays authoritative. See the [final acceptance report](docs/final-acceptance-report.md).

## Verification

```powershell
cd backend
php artisan test
php artisan migrate:status
php vendor/bin/pint --test
```

```powershell
cd frontend
npm test
npm run lint
npm run build
```

CI runs the Laravel suite with SQLite and MariaDB 10.4 plus frontend lint/build. For an isolated **local test database**, create `praktika_p2_test` and run `php vendor/bin/phpunit -c phpunit.mariadb.xml` from `backend/`. Before Laravel's database test traits run, the test guard allows only in-memory SQLite or local `praktika_p2_test`; database URLs and read/write connection overrides are rejected. Never run `migrate:fresh` on `praktika_p2`.

The [acceptance-test matrix](docs/acceptance-test-matrix.md) maps all 18 PDF scenarios (T01-T18) to backend/frontend tests, environments and remaining manual checks. Day 18 results, including the MariaDB concurrency run, are recorded in the [Day 18 report](docs/day-18-progress.md). Day 21 live results, blockers and the final recommendation are in the [final acceptance report](docs/final-acceptance-report.md).

The [ER diagram](docs/database/er-diagram.md) covers the planned platform, while [schema design](docs/database/schema-design.md) distinguishes the Day 2 tables from later migrations. New schema tests cover relationships, unique constraints, foreign keys, deletion restrictions, and repeatable seeding.

## Git workflow and status

Day 23 retest: real Chromium verified ASAP checkout and post-success cart clearing; the scheduled-slot API returned an available slot. T07 and T10 have since passed browser verification; the physical three-device demonstration was completed on 2026-12-02 across three devices; no video recording was saved. See [Day 23 progress](docs/day-23-progress.md).

Work is developed on a `feat/...` branch and reviewed through a Pull Request into `main`. Keep unrelated changes and secrets out of commits.

**Current status (2026-12-02):** verification on `feat/final-acceptance` is green. Backend SQLite runs 204 passed / 3 skipped / 1,918 assertions (the skips are MariaDB-only tests); the full MariaDB suite runs **207 passed / 0 skipped / 1,951 assertions**, including 7 `ChannelAuthorizationTest` tests with 28 assertions. Frontend runs **41 passed**, lint reports 0 warnings and 0 errors across 58 files, and the TypeScript + Vite production build passes with one non-blocking chunk-size warning (main JS 636.43 kB, gzip 179.76 kB). The staff-side lifecycle was exercised through the real UI: manager accept, kitchen start/complete/packaging/ready gates, pickup verification, payment gate, handover, duplicate-code rejection and role checks all passed; a physical API + Reverb restart preserved the order and deadline (T17). The private-channel authorization fix and the reconnect guard fix are browser-verified (T07 and T10 pass in a real Chromium browser), and the checkout UI was verified through the real cart → quote → **Place order** → order page path. The **physical three-device demonstration was completed on 2026-12-02 across three devices**; no video recording was saved. The acceptance-test matrix maps all 18 PDF scenarios (T01-T18) to backend/frontend tests, environments and remaining manual checks. Day 21 live results, blockers and the final recommendation are in the [final acceptance report](docs/final-acceptance-report.md). Repository-wide Pint still reports pre-existing style failures: eight tracked files were verified unchanged from `HEAD`, plus two untracked local inspection scripts; no auto-fixes were applied.
