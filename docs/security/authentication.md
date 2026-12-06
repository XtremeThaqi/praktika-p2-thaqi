# Authentication and authorisation

## How signing in works

Sofra uses Laravel Sanctum with normal session cookies, no tokens:

1. The React app calls `GET /sanctum/csrf-cookie`.
2. On every write it sends the `XSRF-TOKEN` cookie back in the `X-XSRF-TOKEN` header.
3. All requests use `credentials: include`. The session cookie is HttpOnly, and nothing is kept in `localStorage`.

The session is renewed when you sign in or register, and destroyed when you sign out. The frontend and API must run on the same host name (for example `127.0.0.1` on ports 5173 and 8000).

## Account endpoints

| Method and path | Who | Body | Answer |
| --- | --- | --- | --- |
| `POST /api/auth/register` | Visitor | `name`, `email`, `password`, `password_confirmation` | 201 and the profile |
| `POST /api/auth/login` | Visitor | `email`, `password` | 200 and the profile |
| `POST /api/auth/logout` | Signed in | | 204 |
| `GET /api/auth/me` | Signed in | | The profile |
| `PATCH /api/auth/profile` | Signed in | `name` (2–160 characters) | The updated profile |
| `GET /api/staff/branches` | Staff or admin | | The branches you work at, with your role |
| `GET /api/staff/branches/{branch}/context` | Staff of that branch or admin | | Branch name and your role |
| `GET /api/staff/branches/{branch}/memberships` | Manager of that branch or admin | | The branch's staff |
| `POST /api/staff/branches/{branch}/memberships` | Manager of that branch or admin | `email` or `user_id`, `role`, optional `station_id` for kitchen | Adds (or reactivates) a staff member; max 20 a minute |
| `PATCH /api/staff/branches/{branch}/memberships/{membership}` | Manager of that branch or admin | `role` and/or `is_active` | The updated membership |

- Registration rejects any extra field (like `is_platform_admin` or `role`), so nobody can make themselves an admin.
- Emails are trimmed and lowercased.
- Passwords need at least 12 characters and are stored hashed.
- The profile contains the ID, name, email, the admin flag and active staff roles; never the password hash.
- The email can't be changed.
- A wrong login always gets the same `401` message.

## Roles

| Role | What it can do |
| --- | --- |
| Visitor | Browse menus |
| Customer | Order and see their own orders |
| Manager (per branch) | Run their branch: orders, profile, hours, pickup settings, menu, staff, reports. Can add kitchen and pickup staff, but not other managers or admins. |
| Kitchen (per branch) | Prepare orders; with a station, only that station's items |
| Pickup (per branch) | Check codes, record payment, hand orders over |
| Platform administrator | Approve restaurants, manage branches, types and accounts |

A person can have different roles at different branches. Inactive memberships count for nothing. Permission always comes from the database, never from an ID the browser sends. A branch you can't access returns `404`, so you can't even tell it exists.

When a manager adds staff by email, an unknown address, an admin, themselves and an existing manager all get the same error. The form never reveals who has an account.

## Rate limits

| What | Limit |
| --- | --- |
| Login | 5 a minute per email and IP |
| Registration | 10 an hour per IP |
| Placing orders | 10 a minute per user and IP |
| Pickup code (verify and handover) | 20 a minute per user and IP |

Going over the limit returns `429` with `Retry-After`.

## Suspended accounts

An administrator can suspend any account except their own and other admins'. A suspended user is signed out on their next request (`401`, `code: account_suspended`). Signing in returns `403` with the same code, but only after the password is checked, so a stranger can't find out that the account is suspended. Their orders and history are kept, and reactivating restores access.

## Creating accounts by hand

From `backend/`:

- `php artisan sofra:admin-create` creates an administrator. It asks for the email, name and password (hidden).
- `php artisan sofra:demo-passwords` sets one local password for all six demo accounts (local only, asks first).

No password is stored in the code or the seed data.

## Production

Use HTTPS with the exact frontend and API origins in `FRONTEND_ORIGINS` and `SANCTUM_STATEFUL_DOMAINS`, and set `APP_ENV=production`, `APP_DEBUG=false` and `SESSION_SECURE_COOKIE=true`. Rate limits need a shared cache if there's more than one server.

## Tests

The security tests run on SQLite (`php artisan test`) and on the separate `praktika_p2_test` database (`php vendor/bin/phpunit -c phpunit.mariadb.xml`). A guard stops the tests from running against any other database.
