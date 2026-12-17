# Deployment notes

Besides the web server, live updates need two background processes in production: **Reverb** and a **queue worker**.

| Process | Command (from `backend/`) | What it does |
| --- | --- | --- |
| Laravel API | the web server (`php artisan serve` locally) | Every request; saves orders, statuses and notifications |
| Reverb | `php artisan reverb:start` | Pushes order changes and new notifications to the browser |
| Queue worker | `php artisan queue:work` | Sends the push for new customer notifications |

Keep Reverb and the queue worker running under a supervisor (Supervisor, systemd or similar). After every deploy, run `php artisan reverb:restart` and `php artisan queue:restart`.

The free public demo runs the API and Reverb in one container without a queue worker. See [live-demo.md](live-demo.md).

## Settings

- `BROADCAST_CONNECTION=reverb`, plus `REVERB_APP_ID`, `REVERB_APP_KEY`, `REVERB_APP_SECRET`, `REVERB_HOST`, `REVERB_PORT` and `REVERB_SCHEME`.
- Build the frontend with matching `VITE_REVERB_*` values. The browser must be able to reach Reverb (use `wss` with HTTPS).
- `QUEUE_CONNECTION=database` or `redis` in production. Locally `sync` runs the job inside the request, so no worker is needed.

## Two kinds of messages

1. **Order changes** are sent straight to Reverb after the database commit, without the queue. Customers listen on `private-orders.{id}`, staff on their branch, kitchen and station channels.
2. **Customer notifications** ("Ready for pickup", "Pickup time changed") are saved first and then pushed on `private-users.{id}` by a queued job, so they need the queue worker.

A failed push is logged and never makes a saved change fail.

## If something is down

| Down | What still works | What gets worse |
| --- | --- | --- |
| Reverb | Every order action is saved; nothing is lost | No live updates. The tracking page re-reads the order every 15 seconds and offers a refresh button after 60 seconds, the bell checks every 60 seconds, and staff press Refresh. The 5-second requirement (T07, T08) isn't met. |
| Queue worker | Order changes still arrive live | Notifications are saved and appear through the bell's 60-second check; the instant push waits until the worker is back |
| Both | Everything is saved | The app works by refreshing: tracking every 15 s, the bell every 60 s, staff by hand |

## Check after a deploy

1. `php artisan about` shows broadcasting `reverb` and a real queue connection.
2. Open an order as the customer; the live indicator says connected.
3. Accept the order as the manager; the customer's page changes within a few seconds without reloading.
4. Mark it ready in the kitchen while the customer is on another page; the bell count goes up.
