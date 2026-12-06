# Setup, demo data and troubleshooting

The longer version of the [README](../../README.md) setup.

## Screenshots

All screenshots use the fictional demo data, at 1280 px wide (one at 390 px). The food photos are CC0 images listed in `backend/database/seeders/assets/demo-photos/CREDITS.md`. The home and discovery shots were taken in the evening, so most restaurants show as closed.

| | |
| --- | --- |
| ![Home page restaurant cards, each with a dish photo and an open or closed badge](../screenshots/home.png) **Home**: restaurant cards with a photo from each menu | ![Restaurant discovery with filters and restaurant cards with dish photos](../screenshots/discovery.png) **Discovery**: filters by type, city and opening hours |
| ![Demo Pizzeria Ardhi menu with dish photos, descriptions and the branch switcher](../screenshots/menu.png) **Menu**: dish photos, branch switcher, opening hours | ![Cart with two dishes, pay at the counter and a pickup time choice](../screenshots/cart.png) **Cart**: server-priced total, ASAP or a set time |
| ![Order tracking showing Preparing, the timeline and the ready time](../screenshots/tracking.png) **Tracking**: status first, ready time, hidden pickup code | ![The same tracking page on a 390 px phone screen](../screenshots/tracking-mobile.png) **Tracking on a phone** |
| ![Kitchen cards with large order numbers, one late order and live updates connected](../screenshots/kitchen.png) **Kitchen**: earliest deadline first, one next step per order | ![Pickup counter with the code field first and ready orders below](../screenshots/pickup.png) **Pickup counter**: code field first, payment before handover |
| ![Branch overview with waiting, kitchen, ready, late and collected counts](../screenshots/manager-overview.png) **Manager overview**: what needs attention now | ![Branch staff screen with the add-by-email form and the people with access](../screenshots/staff.png) **Staff**: add by email, roles and stations |
| ![Platform overview with counts for restaurants, branches, orders, accounts and types](../screenshots/admin-overview.png) **Admin overview**: counts that link to each screen | |

## Requirements

- PHP 8.2+ with `pdo_mysql`, `pdo_sqlite`, `mbstring`, `openssl` and `zip`
- Composer 2
- Node.js 22 and npm 10+
- MySQL 8 or MariaDB 10.4+ (XAMPP works on Windows)

## Installing

1. Start MySQL (for example from the XAMPP Control Panel) and create the database:

   ```sql
   CREATE DATABASE praktika_p2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

2. Backend:

   ```powershell
   cd backend
   composer install
   Copy-Item .env.example .env
   php artisan key:generate
   ```

   In `backend/.env`, set `DB_USERNAME` and `DB_PASSWORD` (XAMPP's default is `root` with no password). Keep `DB_DATABASE=praktika_p2`, `SANCTUM_STATEFUL_DOMAINS=127.0.0.1:5173,localhost:5173` and `FRONTEND_ORIGINS=http://127.0.0.1:5173,http://localhost:5173`. Then:

   ```powershell
   php artisan migrate
   php artisan storage:link
   ```

3. Frontend:

   ```powershell
   cd frontend
   npm ci
   Copy-Item .env.example .env
   ```

4. Start everything, each in its own terminal:

   ```powershell
   cd backend; php artisan serve --port=8000
   cd backend; php artisan reverb:start --port=8080
   cd frontend; npm run dev
   ```

5. Open `http://127.0.0.1:5173`. Use `127.0.0.1` for both the frontend and the API, so the session cookie works.

The Reverb key, host and port in both `.env` files must match.

## Demo data

```powershell
cd backend
php artisan sofra:demo-seed
php artisan sofra:demo-passwords
```

`sofra:demo-seed` only runs locally (`APP_ENV=local`) and is safe to run again. It creates:

- six restaurant types and five approved restaurants. Demo Pizzeria Ardhi has two branches; its Stacion branch is in Prishtinë and the rest are in Lipjan;
- seven branches, one of them suspended (the closed-branch case);
- 36 dishes, 12 option groups and 12 kitchen stations; six dishes are sold out;
- six accounts with no password (admin, manager, kitchen, pickup and two customers) and 14 staff memberships. The accounts are listed in the [README](../../README.md#demo-data). The admin opens `/admin/overview`, the manager `/manage/branches/1/overview`;
- 18 orders in every status, including a scheduled one, a late one, a full pickup slot and used pickup codes;
- food photos for most dishes (run `storage:link` once so they show).

`sofra:demo-passwords` asks once for a password and sets it on all six accounts. Don't use a real password. For a real administrator, use `php artisan sofra:admin-create`.

Opening hours are fictional (Europe/Belgrade):

| Branch | Hours |
| --- | --- |
| Demo Furra Drita (bakery) | Mon–Sat 06:00–15:00, Sun 07:00–13:00 |
| Demo Kafe Panorama, Qendër | Mon–Fri 07:30–19:00, Sat–Sun 09:00–19:00 |
| Demo Laboratori i Shpejtë | Every day 10:00–01:00 |
| Demo Pizzeria Ardhi, Qendër | Every day 11:00–23:00 |
| Demo Pizzeria Ardhi, Stacion | Every day 12:00–22:00 |
| Demo Kuzhina Lisi | Mon–Sat 12:00–22:00, closed Sunday |

Order times are relative to when you seed. Rebuild shortly before a demo (`php artisan migrate:fresh` on the demo database only, then both commands) so the "late" and scheduled orders look right. After about 45 minutes the ASAP orders turn late too.

`php artisan db:seed` only adds a small set of test data; use `sofra:demo-seed` for the demo.

## Environment and security

- `backend/.env.example` holds the database, CORS (`FRONTEND_ORIGINS`), Sanctum, session and Reverb (`REVERB_*`) settings. `frontend/.env.example` holds `VITE_API_BASE_URL` and `VITE_REVERB_*`.
- Both `.env` files stay out of Git; the example values are local placeholders.
- The browser uses session cookies and a CSRF token; no token is stored in the browser. See [authentication](../security/authentication.md).
- For production: HTTPS, `APP_ENV=production`, `APP_DEBUG=false`, `SESSION_SECURE_COOKIE=true` and the exact frontend origin.

## Queue worker

Customer notifications are pushed by a queued job. Locally `QUEUE_CONNECTION=sync` runs it inside the request, so no worker is needed. In production use `database` or `redis` and keep `php artisan queue:work` running. More in the [deployment notes](deployment-notes.md).

## Tests

```powershell
cd backend
php artisan test                                   # SQLite
php vendor/bin/phpunit -c phpunit.mariadb.xml      # MariaDB, local praktika_p2_test only
php vendor/bin/pint --test
```

```powershell
cd frontend
npm test
npm run lint
npm run build
node tests/customer-regression.mjs                 # needs the Vite dev server running
```

The MariaDB tests need a separate database called `praktika_p2_test`. A guard refuses to run tests against any other database. Never run `migrate:fresh` on `praktika_p2`. Results are in the [acceptance-test matrix](../testing/acceptance-test-matrix.md).

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Photo upload fails with a temporary-file warning | PHP's `upload_tmp_dir` must exist and be writable (check with `php -i`), then restart PHP |
| Photos don't show | Run `php artisan storage:link` once; keep `backend/storage/app/public` writable |
| Signed out straight away, or 419 errors | Open the app on `127.0.0.1`, the same host as the API, and check `SANCTUM_STATEFUL_DOMAINS` |
| No live updates | Is Reverb running? Do the `REVERB_*` and `VITE_REVERB_*` values match? |
| Check the database connection | `php artisan migrate:status` |

## Git workflow

Work happens on a `feat/...` or `docs/...` branch and is merged into `main` with a merge commit after CI passes.
