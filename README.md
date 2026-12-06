# Sofra — Restaurant Food Ordering Platform

Sofra is a restaurant pickup ordering platform for Project 02 of the Shkolla Digjitale Lipjan professional internship. Customers find a restaurant, choose a branch, order from its menu, pick an ASAP or scheduled pickup time, follow the order live and collect it with a one-time QR or manual code, paying at the counter. Branch staff work from separate manager, kitchen and pickup screens, and platform administrators approve restaurants and manage the platform. Progress against the specification is tracked in [requirements status](docs/project/requirements-status.md).

| | | |
| --- | --- | --- |
| ![Home page with restaurant search and a featured dish](docs/screenshots/home.png) **Home** | ![Order tracking showing Preparing, the timeline and the ready time](docs/screenshots/tracking.png) **Tracking** | ![Kitchen cards with large order numbers and one late order](docs/screenshots/kitchen.png) **Kitchen** |

All 11 screenshots are in [setup and details](docs/operations/setup.md#screenshots).

## Features by role

- **Customer:** browse restaurants and menus by type, city and opening hours, customise dishes, choose ASAP or a pickup slot, track the order live, get notifications, and show a QR or manual pickup code.
- **Manager:** branch overview, profile, opening hours and pickup settings, menu and photos, staff and stations, and reports on orders, revenue and preparation.
- **Kitchen:** live queue with the earliest deadline first. Staff accept or reject an order, set or change its ready time, and move it to preparing and ready.
- **Pickup:** verify the code, record payment at the counter and confirm handover.
- **Administrator:** approve, suspend and edit restaurants and branches, and manage restaurant types, user accounts and the platform overview.

## Quick start

Prerequisites: PHP 8.2+ (`pdo_mysql`, `pdo_sqlite`, `mbstring`, `openssl`, `zip`), Composer 2, Node.js 22 / npm 10+, MySQL 8 or MariaDB 10.4+ (XAMPP works). Create a database named `praktika_p2` (`utf8mb4`).

```powershell
cd backend
composer install
Copy-Item .env.example .env       # then set DB_USERNAME / DB_PASSWORD
php artisan key:generate
php artisan migrate
php artisan storage:link

cd ../frontend
npm ci
Copy-Item .env.example .env
```

Start each process in its own terminal:

```powershell
cd backend; php artisan serve --host=127.0.0.1 --port=8000           # API
cd backend; php artisan reverb:start --host=127.0.0.1 --port=8080    # WebSockets
cd frontend; npm run dev -- --host 127.0.0.1 --port 5173              # React (Vite)
cd backend; php artisan queue:work                                    # queue worker (production; local uses QUEUE_CONNECTION=sync)
```

Open `http://127.0.0.1:5173`. Full installation, environment variables, the demo dataset and troubleshooting are in [docs/operations/setup.md](docs/operations/setup.md).

## Demo accounts

Load the fictional demo data (local only), then set one local password for all six demo accounts. The second command asks for the password; no password is stored in the repository.

```powershell
cd backend
php artisan sofra:demo-seed
php artisan sofra:demo-passwords
```

| Email | Role |
| --- | --- |
| `admin@demo.sofra.invalid` | Platform administrator (`/admin/overview`) |
| `manager@demo.sofra.invalid` | Branch manager of Demo Pizzeria Ardhi, Qendër (`/manage/branches/1/overview`) |
| `kitchen@demo.sofra.invalid` | Kitchen staff |
| `pickup@demo.sofra.invalid` | Pickup staff |
| `customer-one@demo.sofra.invalid` | Customer |
| `customer-two@demo.sofra.invalid` | Customer |

## Architecture

- **Frontend:** React 19, TypeScript, Vite and Tailwind CSS 4, a single-page app in `frontend/`.
- **Backend:** a Laravel 12 REST API in `backend/`, with a MySQL/MariaDB database.
- **How the parts talk:**
  - The browser calls the API with Sanctum session cookies and CSRF protection; no token is kept in browser storage.
  - Order changes are broadcast through Laravel Reverb on private channels, and the browser receives them with Laravel Echo.
  - Customer notifications are pushed by a queued job, which the queue worker runs.
  - The API stays the source of truth, and pages reload from it after a reconnect.

See the [ER diagram](docs/database/er-diagram.md) and the [API docs](docs/api/).

## Running the tests

```powershell
cd backend; php artisan test                                  # SQLite
cd backend; php vendor/bin/phpunit -c phpunit.mariadb.xml     # MariaDB, local praktika_p2_test only
cd frontend; npm test; npm run lint; npm run build
```

CI runs all of these on every pull request. The 18 required scenarios (T01–T18) are mapped to tests in the [acceptance-test matrix](docs/testing/acceptance-test-matrix.md).

## Documentation

Everything else is listed in the [documentation index](docs/README.md): API, database, security, frontend, testing, operations, project and daily progress.
