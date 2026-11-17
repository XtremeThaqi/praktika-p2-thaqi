# Sofra — Restaurant Food Ordering Platform

Sofra is a restaurant pickup ordering platform being built for Project 02 of the Shkolla Digjitale Lipjan professional internship. Days 1–3 established the application, data model, and authentication. Day 4 added restaurant administration and authorized branch management. Day 5 added branch-isolated menu tables and pricing rules. Day 6 added a manager menu editor. Day 7 adds public branch discovery and customer menus. Day 8 adds product customization, a local shopping cart and read-only server price quotes. Order placement belongs to later days.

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

An administrator created through `php artisan sofra:admin-create` can open `/admin/restaurants` to create and review restaurants, approve or suspend them, and add branches. A user with an active manager membership can open an assigned branch from `/account` to update its profile, opening hours, pickup settings, and menu. The menu route is `/manage/branches/{id}/menu`. Anyone can browse published menus at `/menu` and open a branch menu at `/menu/{id}` without an account. See the [management API contract](docs/api/restaurant-management.md), [menu API contract](docs/api/menu-management.md), [public menu API contract](docs/api/public-menu.md), and [design system](docs/design-system.md).

Product image uploads require a writable PHP `upload_tmp_dir`. On XAMPP Windows, check that the configured directory exists and the PHP process can write to it. If uploads report a temporary-file warning, set this in the PHP configuration used by the server and restart PHP; `php -i` shows the active value. Keep `backend/storage/app/public` writable and run `php artisan storage:link` once to display uploaded images. Never commit the uploaded files.

To add the optional **fictional foundation data**, stop the backend server or use another terminal in `backend/` and run:

```powershell
php artisan db:seed
```

This creates six business categories, three restaurants, four branches, five demo users, and four staff memberships. It is safe to rerun. Demo email addresses use `.invalid`; their passwords are random. To explicitly set a local password for all five fictional accounts, run `php artisan sofra:demo-passwords` and enter it at the hidden prompt. This command is local-only and requires confirmation; it never runs during seeding. To create the first administrator, run `php artisan sofra:admin-create`. An existing account can only be promoted with the explicit `--promote-existing` option and confirmation. Do not use a real password for demo accounts.

## Environment and security

`backend/.env.example` defines MySQL, `FRONTEND_ORIGINS`, `SANCTUM_STATEFUL_DOMAINS`, and session settings. `frontend/.env.example` defines `VITE_API_BASE_URL`. The browser uses credentialed session cookies and Sanctum's CSRF cookie; no bearer token is stored in browser storage. Both `.env` files are excluded from Git. For HTTPS production, set `APP_ENV=production`, `APP_DEBUG=false`, `APP_URL=https://...`, the exact HTTPS frontend origin/stateful domain, and `SESSION_SECURE_COOKIE=true`. Set cookie domain only when the deployed hostnames need it. See [authentication and authorization](docs/authentication.md) for API contracts and roles.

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

The [ER diagram](docs/database/er-diagram.md) covers the planned platform, while [schema design](docs/database/schema-design.md) distinguishes the Day 2 tables from later migrations. New schema tests cover relationships, unique constraints, foreign keys, deletion restrictions, and repeatable seeding.

## Git workflow and status

Work is developed on a `feat/day-XX-*` branch and reviewed through a Pull Request into `main`. Day 7 public discovery is already merged into `main`. Day 8 is being restored from `feat/day-08-shopping-cart-mainline` through [PR #11](https://github.com/XtremeThaqi/praktika-p2-thaqi/pull/11); it is based directly on current `main`. Keep unrelated changes and secrets out of commits.

**Current status:** Day 8 cart review is proposed in [PR #11](https://github.com/XtremeThaqi/praktika-p2-thaqi/pull/11) and is not yet part of `main`. See the [Day 8 report](docs/day-08-progress.md), [cart architecture](docs/frontend/cart-architecture.md), [quote API](docs/api/cart-quote.md), [Day 7 report](docs/day-07-progress.md) and [public menu API](docs/api/public-menu.md). To add optional fictional menus after foundation seeding, run `php artisan db:seed --class=MenuDemoSeeder` from `backend/`. Seeded restaurants start as `pending`; approve one through administration before expecting it in public discovery. The cart stays in the browser and no order is placed. Kitchen workflow, WebSocket tracking and payment remain future work. Earlier reports: [Day 1](docs/day-01-progress.md), [Day 2](docs/day-02-progress.md), [Day 3](docs/day-03-progress.md), [Day 4](docs/day-04-progress.md), [Day 5](docs/day-05-progress.md), [Day 6](docs/day-06-progress.md).
