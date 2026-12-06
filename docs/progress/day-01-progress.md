# Day 1 progress — November 10, 2026

## Implemented

- Created an independent monorepo for Sofra with Laravel 12 API, React/TypeScript/Vite/Tailwind frontend, documentation, and GitHub Actions checks.
- Added `GET /api/health`, JSON handling for API errors, and CORS origins configured through `FRONTEND_ORIGINS`.
- Added a responsive application shell that requests the real health endpoint and shows loading, success, and retryable error states.
- Configured a separate local `praktika_p2` MySQL/MariaDB database. Only Laravel's default migrations were run; restaurant and order schema belongs to Day 2.
- Kept the 15-page Project 02 specification locally and excluded it from Git.

## Verification observed locally

- PHP 8.2.12, Composer 2.8.9, Node 22.23.1, npm 10.9.0, and MariaDB 10.4.32 were available.
- Laravel and Vite development servers started at `127.0.0.1:8000` and `127.0.0.1:5173`.
- `GET /api/health` returned HTTP 200 and `{"status":"ok","service":"sofra-api"}`.
- An API CORS preflight from `http://127.0.0.1:5173` returned HTTP 204 and the matching allow-origin header.
- The browser loaded the mobile React page, received HTTP 200 from the Laravel health endpoint, displayed “API connected,” had no JavaScript page errors, and had no horizontal overflow at 390 px.
- The independent `praktika_p2` database was created and Laravel's three default migrations ran successfully. `php artisan migrate:status` reported all three as ran.
- Laravel's test suite: 4 tests passed, 7 assertions. The new tests cover health JSON and JSON 404 handling.
- Frontend lint and production build passed. npm reported zero vulnerabilities at installation time.
- GitHub Actions run [42842341509](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/42842341509) completed successfully; both backend and frontend jobs passed.

An attempted parallel rerun hit the Windows paging-file limit. Running the checks sequentially resolved this environment issue; the final Laravel tests, Pint check, frontend lint, and frontend build all passed.

## Boundaries and next work

Day 1 does not include authentication, restaurant entities, menu data, carts, orders, WebSockets, QR verification, or payments. Day 2 should begin with the ER diagram and business migrations, using UTC timestamps and integer cents as required by the specification. The health endpoint shows API availability only; database connectivity is verified separately through migrations. [Pull Request #1](https://github.com/XtremeThaqi/praktika-p2-thaqi/pull/1) is open for review against `main` and has not been merged.
