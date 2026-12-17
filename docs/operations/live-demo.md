# Live demo

How the public demo is hosted for free, and how to set it up again from nothing.

| Part | Where | What it does |
| --- | --- | --- |
| Website | Vercel Hobby (root `frontend`) | Serves the React app and forwards `/api`, `/sanctum` and `/storage` to the API |
| API and Reverb | Render free web service, Frankfurt (root `backend`, Docker) | One container: nginx, PHP and Reverb |
| Database | TiDB Cloud Starter, Frankfurt, spending limit $0 | MySQL-compatible database |
| Nightly reset | GitHub Actions, `demo-refresh.yml` | Puts the demo data back every night |

The browser sees one site, so the sign-in cookie works. Only the WebSocket goes straight to Render.

## Demo mode

`SOFRA_DEMO_MODE=true` turns it on. It is off everywhere else, and then none of this exists.

- Visitors sign in by role, without a password.
- The administrator can look at everything and change nothing.
- Staff, opening hours, branch settings and photos cannot be changed. Orders and menus can.
- Demo Pizzeria Ardhi, Qendër is open all day, so there is always somewhere to order.
- Rate limits are higher, because all visitors reach the API through the same proxies.
- `php artisan sofra:demo-refresh` **deletes every order and account** and seeds the demo again. It refuses to run outside demo mode, or when an administrator exists who is not a demo account.

## Set it up

### 1. Database

Run this in the TiDB SQL editor **before** the first migration. Without it TiDB accepts CHECK rules but ignores them, so the migrations stop with an error.

```sql
SET GLOBAL tidb_enable_check_constraint = ON;
CREATE DATABASE sofra;
```

### 2. Render

Docker web service, free plan, root directory `backend`, health check path `/up`.

| Variable | Value |
| --- | --- |
| `APP_ENV`, `APP_DEBUG` | `production`, `false` |
| `APP_KEY` | from `php artisan key:generate --show`. Never change it: it encrypts the pickup codes |
| `APP_URL`, `FRONTEND_ORIGINS` | `https://<site>.vercel.app` |
| `SANCTUM_STATEFUL_DOMAINS`, `REVERB_ALLOWED_ORIGINS` | `<site>.vercel.app` |
| `SOFRA_DEMO_MODE` | `true` |
| `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | `mysql` and the TiDB login |
| `SESSION_DRIVER`, `SESSION_SECURE_COOKIE` | `database`, `true` |
| `CACHE_STORE`, `QUEUE_CONNECTION`, `MAIL_MAILER`, `LOG_CHANNEL` | `file`, `sync`, `log`, `stderr` |
| `BROADCAST_CONNECTION` | `reverb` |
| `REVERB_APP_ID`, `REVERB_APP_KEY`, `REVERB_APP_SECRET` | any ID, and two long random values |
| `REVERB_HOST`, `REVERB_PORT`, `REVERB_SCHEME` | `127.0.0.1`, `8080`, `http` (Laravel talks to Reverb inside the container) |

The container migrates the database on every start and fills it when it is empty.

### 3. Vercel

Root directory `frontend`. The API runs at `sofra-api-qvhi.onrender.com` and the site at `sofra-erblin.vercel.app`. If the Render address ever changes, change it in `frontend/vercel.json` too.

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `/` |
| `VITE_SOFRA_DEMO` | `true` |
| `VITE_REVERB_APP_KEY` | the same as `REVERB_APP_KEY`. It is public; the secret is not |
| `VITE_REVERB_HOST`, `VITE_REVERB_PORT`, `VITE_REVERB_SCHEME` | `sofra-api-qvhi.onrender.com`, `443`, `https` |

### 4. GitHub Actions secrets

`DEMO_APP_KEY` (the same as on Render), `DEMO_DB_HOST`, `DEMO_DB_PORT`, `DEMO_DB_DATABASE`, `DEMO_DB_USERNAME` and `DEMO_DB_PASSWORD`.

## Good to know

- Render stops the server after 15 minutes without visitors. The next visit waits for it to start, and the site says so.
- Before showing the demo, open it once and run **Refresh the live demo** from the Actions tab.
- The free Render hours are shared by all free services in one workspace, so don't keep the server awake with a pinger.
- A refresh signs everyone out.
- GitHub pauses scheduled workflows after 60 days without activity in the repository. Turn it on again in the Actions tab.
- Order numbers can jump on TiDB. That is normal.

## If something is wrong

| What you see | Look at |
| --- | --- |
| Nothing loads after a few minutes | Render logs, lines that start with `[start]` |
| "migrations failed" in the logs | The `DB_*` values, or the CHECK setting in step 1 |
| Sign-in does not stick | `SANCTUM_STATEFUL_DOMAINS` and `FRONTEND_ORIGINS` must match the Vercel address |
| Pages work but nothing updates live | The `VITE_REVERB_*` values, `REVERB_ALLOWED_ORIGINS`, and whether Reverb keeps restarting in the logs |
