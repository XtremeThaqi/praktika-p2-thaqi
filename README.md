# Sofra

Order food from local restaurants and pick it up at the counter.

Project 02 · Praktika Profesionale 2026/27 · Shkolla Digjitale Lipjan

**Live demo: [sofra-erblin.vercel.app](https://sofra-erblin.vercel.app)**. Sign in by role, no password needed. The demo staff work at Demo Pizzeria Ardhi, Qendër (Lipjan), so order there to watch it arrive live. The first visit can take a minute while the free server wakes up.

| Home | Tracking | Kitchen |
| --- | --- | --- |
| ![Home](docs/screenshots/home.png) | ![Tracking](docs/screenshots/tracking.png) | ![Kitchen](docs/screenshots/kitchen.png) |

## What it does

- **Customers** find a restaurant, order with options, and follow the order live until it's ready.
- **Restaurants** have separate screens for the manager, the kitchen and the pickup counter.
- **Admins** approve restaurants and manage accounts.

Payment happens at pickup. The customer shows a QR code, staff check it and hand the order over.

## Tech

React + TypeScript (Vite, Tailwind) · Laravel 12 · MySQL · Laravel Reverb

The React app talks to the Laravel API. When an order changes, Laravel broadcasts it through Reverb and the page updates without a refresh. See the [ER diagram](docs/database/er-diagram.md) and the [API docs](docs/api/).

## Architecture

```mermaid
flowchart LR
    subgraph Vercel
        SPA["React app<br/>(TypeScript, Vite)"]
    end
    subgraph Render["Render (one container)"]
        API["Laravel 12 API<br/>sessions, roles, order rules"]
        Reverb["Laravel Reverb<br/>WebSocket server"]
    end
    DB[("MySQL-compatible database<br/>MariaDB locally, TiDB live")]

    Browser(["Browser:<br/>customer, manager, kitchen,<br/>pickup, admin"]) -->|"loads the app"| SPA
    Browser -->|"HTTPS + session cookie<br/>(Sanctum, CSRF)"| API
    API -->|"reads and writes<br/>in transactions"| DB
    API -->|"after commit: order changed<br/>(IDs, status, version)"| Reverb
    Reverb -.->|"WebSocket, private channels<br/>per order, branch, kitchen, station"| Browser
```

1. The browser loads the React app from Vercel, then calls the Laravel API on Render with a session cookie. Every staff route checks the user's role at that branch.
2. The API saves each change in the database inside a transaction. Prices, slot capacity and the order's status are checked there, never trusted from the browser.
3. After the commit, the API tells Reverb what changed. Reverb pushes a small event (no names, codes or payment details) over a WebSocket to the private channels allowed to see it.
4. On that event the page re-reads the order from the API, so the screen always shows what is saved. If Reverb can't be reached, nothing is lost: the tracking page re-reads the order every 15 seconds and staff press Refresh.

Locally everything runs on your machine (see [Run](#run)); production setup and what happens when Reverb is down are in the [deployment notes](docs/operations/deployment-notes.md).

## Setup

You need PHP 8.2+, Composer, Node.js 22 and MySQL (XAMPP works). Create a database called `praktika_p2`.

```powershell
cd backend
composer install
Copy-Item .env.example .env    # set DB_USERNAME and DB_PASSWORD
php artisan key:generate
php artisan migrate
php artisan storage:link

cd ../frontend
npm ci
Copy-Item .env.example .env
```

## Run

Each in its own terminal:

```powershell
cd backend; php artisan serve --port=8000
cd backend; php artisan reverb:start --port=8080
cd frontend; npm run dev
cd backend; php artisan queue:work    # only needed in production
```

Then open http://127.0.0.1:5173.

## Demo data

```powershell
cd backend
php artisan sofra:demo-seed
php artisan sofra:demo-passwords    # asks for one password for all demo accounts
```

| Email | Role |
| --- | --- |
| admin@demo.sofra.invalid | Admin |
| manager@demo.sofra.invalid | Manager |
| kitchen@demo.sofra.invalid | Kitchen |
| pickup@demo.sofra.invalid | Pickup |
| customer-one@demo.sofra.invalid | Customer |
| customer-two@demo.sofra.invalid | Customer |

The public demo signs in by role instead. [How it is hosted](docs/operations/live-demo.md).

## Tests

```powershell
cd backend; php artisan test
cd frontend; npm test
```

## Docs

More details, all screenshots and the test report are in [docs/](docs/README.md).
