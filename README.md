# Sofra — Restaurant Food Ordering Platform

Sofra is a restaurant pickup ordering platform being built for Project 02 of the Shkolla Digjitale Lipjan professional internship. This repository contains a React frontend and a Laravel API. Day 1 establishes the foundation only: a responsive application shell, API health check, MySQL configuration, tests, and CI. Restaurant and order features are scheduled for later days.

## Stack and structure

- `backend/` — Laravel 12 API (PHP 8.2+)
- `frontend/` — React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router
- `docs/` — progress and setup notes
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

Set `DB_USERNAME` and `DB_PASSWORD` in `backend/.env` for your local MySQL account. The example assumes the common XAMPP development account (`root` with an empty password); use your own local credentials if different. Keep `DB_DATABASE=praktika_p2`. Then run:

```powershell
php artisan migrate
php artisan serve --host=127.0.0.1 --port=8000
```

In another PowerShell terminal:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173`. The page requests `GET http://127.0.0.1:8000/api/health` and displays its real connection state. The API health response reports API availability; it does not test MySQL connectivity. Use `php artisan migrate:status` to verify the local database connection.

## Environment and security

`backend/.env.example` defines the application URL, MySQL connection, and `FRONTEND_ORIGINS` (a comma-separated list of permitted browser origins). `frontend/.env.example` defines `VITE_API_BASE_URL`. Use matching hostnames and ports when changing either side. Only variables prefixed `VITE_` are exposed to browser code; never put secrets there. Both `.env` files are excluded from Git. Set `APP_ENV=production` and `APP_DEBUG=false` in production. The API sends JSON errors for `/api/*` requests.

## Verification

```powershell
cd backend
php artisan test
php artisan migrate:status
```

```powershell
cd frontend
npm run lint
npm run build
```

The health endpoint has an automated feature test. CI runs the Laravel test suite with in-memory SQLite and runs frontend lint and build. Local MySQL migration verification is separate from CI.

## Git workflow and status

Work is developed on a `feat/day-XX-*` branch and reviewed through a Pull Request into `main`. Day 1 is on `feat/day-01-foundation`. Keep unrelated changes and secrets out of commits.

**Current status:** Day 1 foundation. No restaurant catalogue, authentication, ordering, kitchen, WebSocket, or payment functionality has been implemented. See [Day 1 report](docs/day-01-progress.md) for observed checks and remaining setup.
