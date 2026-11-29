# Sofra — Restaurant Food Ordering Platform

Sofra is a restaurant pickup ordering platform for Project 02 of the Shkolla Digjitale Lipjan professional internship. The current Day 17 work adds a security-hardening pass on top of manager branch reports and analytics: order-creation and handover rate limits, a page 10 control audit, and regression coverage. The product already includes authenticated ordering, branch-scoped management, kitchen and pickup-station workflows, private Laravel Reverb order events, customer tracking with a one-time QR/manual pickup code, payment recording at pickup, atomic handover completion, manager/kitchen/pickup live refresh, reconnect recovery and authoritative API synchronization.

## Stack and structure

- `backend/` — Laravel 12 API (PHP 8.2+)
- `frontend/` — React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router
- `docs/` — progress, setup notes, and [database design](docs/database/schema-design.md)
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

An administrator created through `php artisan sofra:admin-create` can open `/admin/restaurants` to create and review restaurants, approve or suspend them, and add branches. A user with an active manager membership can open an assigned branch from `/account` to update its profile, opening hours, pickup settings, and menu. The menu route is `/manage/branches/{id}/menu`. A manager can open `/manage/branches/{id}/reports` for branch-scoped order, revenue, product and preparation analytics over an inclusive date range in the branch timezone. Anyone can browse published menus at `/menu` and open a branch menu at `/menu/{id}` without an account. A user with an active kitchen membership can open `/kitchen/branches/{id}/orders`; a pickup membership opens `/pickup/branches/{id}` to verify the customer's QR/manual code, record payment and confirm handover. See the [management API contract](docs/api/restaurant-management.md), [menu API contract](docs/api/menu-management.md), [public menu API contract](docs/api/public-menu.md), [pickup/payment/handover API contract](docs/api/pickup-handover.md), [branch reports API contract](docs/api/branch-reports.md), [Day 17 security review](docs/security-review.md), and [design system](docs/design-system.md).

Product image uploads require a writable PHP `upload_tmp_dir`. On XAMPP Windows, check that the configured directory exists and the PHP process can write to it. If uploads report a temporary-file warning, set this in the PHP configuration used by the server and restart PHP; `php -i` shows the active value. Keep `backend/storage/app/public` writable and run `php artisan storage:link` once to display uploaded images. Never commit the uploaded files.

To add the optional **fictional foundation data**, stop the backend server or use another terminal in `backend/` and run:

```powershell
php artisan db:seed
```

This creates six business categories, three restaurants, four branches, five demo users, and four staff memberships. It is safe to rerun. Demo email addresses use `.invalid`; their passwords are random. To explicitly set a local password for all five fictional accounts, run `php artisan sofra:demo-passwords` and enter it at the hidden prompt. This command is local-only and requires confirmation; it never runs during seeding. To create the first administrator, run `php artisan sofra:admin-create`. An existing account can only be promoted with the explicit `--promote-existing` option and confirmation. Do not use a real password for demo accounts.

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

The local placeholders in both `.env.example` files must agree on the Reverb key, host, port and HTTP scheme. This implementation uses `ShouldBroadcastNow` and `QUEUE_CONNECTION=sync`, so a queue worker is not required for these order events. Verify the connection by opening the customer tracking page and the manager or kitchen queue, then changing an order through the authorized UI; each view should show its live connection indicator and reload the saved API projection after an event or reconnect.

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

The [acceptance-test matrix](docs/acceptance-test-matrix.md) maps all 18 PDF scenarios (T01-T18) to backend/frontend tests, environments and remaining manual checks. Day 18 results, including the MariaDB concurrency run, are recorded in the [Day 18 report](docs/day-18-progress.md).

The [ER diagram](docs/database/er-diagram.md) covers the planned platform, while [schema design](docs/database/schema-design.md) distinguishes the Day 2 tables from later migrations. New schema tests cover relationships, unique constraints, foreign keys, deletion restrictions, and repeatable seeding.

## Git workflow and status

Work is developed on a `feat/...` branch and reviewed through a Pull Request into `main`. Keep unrelated changes and secrets out of commits.

**Current status:** Day 19 responsive UX and accessibility audit on `feat/responsive-ux`. Frontend-wide responsive checks at 360×800, 390×844, 768×1024, 1024×768 and 1440×900 with zero horizontal overflow. Accessibility fixes: `ManagementUI.Field` now wires `aria-invalid`/`aria-describedby`, `AuthPage` form fields have proper `aria-describedby`, `OrderDeadlineDialog` and `NotificationCenter` have wired error states, touch targets minimum `h-11 w-11`, `motion-reduce:animate-none` applied. UI states verified: loading, empty, error, retry, connection disconnected, order rejected, deadline exceeded, form validation, saving/submitting, empty histories. Wolt Kosovo UX observations documented in `docs/design-system.md` with Sofra design decisions. Frontend tests pass (35/35), lint clean, build successful. Manual checks T07/T10/T17 still pending. All changes uncommitted on `feat/responsive-ux` from Day 18 base commit `68458b8763b8c79a59a969a16694a2a2b4a4fde0`. Implemented: responsive layout wrapping, aria error wiring, touch-target sizing, motion-reduce handling, header skip link, nav link flex-wrap, quantity button height, status dot reduced-motion.
