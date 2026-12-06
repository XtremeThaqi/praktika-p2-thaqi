# Deployment notes: live updates and notifications

Sofra works without live updates, but the order flow the project is judged on
(customer sees acceptance, preparation, deadline changes and "Ready" within a few
seconds, with no reload) needs two background processes in production besides the
web server: **Reverb** and a **queue worker**.

## What must be running

| Process | Command (from `backend/`) | What it carries |
| --- | --- | --- |
| Laravel API | web server (PHP-FPM, Apache, `php artisan serve` locally) | Every request. Saves orders, statuses and notifications. |
| Reverb WebSocket server | `php artisan reverb:start` | Pushes order events to customers and staff, and new notifications to the customer's bell. |
| Queue worker | `php artisan queue:work` | Sends the live push for new customer notifications (see below). |

Run Reverb and the queue worker under a process supervisor (Supervisor, systemd,
or the host's equivalent) so that they restart after a crash or a deploy. After each
deploy, restart both: `php artisan reverb:restart` and `php artisan queue:restart`.

### Configuration

- `BROADCAST_CONNECTION=reverb`, plus `REVERB_APP_ID`, `REVERB_APP_KEY`,
  `REVERB_APP_SECRET`, `REVERB_HOST`, `REVERB_PORT` and `REVERB_SCHEME` for the API.
- The frontend is built with the matching `VITE_REVERB_*` values. The browser must
  be able to reach `REVERB_HOST:REVERB_PORT` (use `wss` behind TLS in production).
- `QUEUE_CONNECTION` must be a real queue (`database` or `redis`) in production.
  Local development uses `sync`, which needs no worker but runs the push inside the
  web request.

## How the two kinds of message travel

1. **Order events** (`App\Events\OrderStateChanged`) use `ShouldBroadcastNow`. They go
   straight from the API to Reverb after the database transaction commits. **They
   do not use the queue.** Customers listen on `private-orders.{id}`; staff on their
   branch, kitchen and station channels.
2. **Customer notifications** ("Ready for pickup", "Pickup time changed") are saved
   to the `notifications` table first, in the request, and then broadcast on
   `private-users.{id}`. Laravel sends that broadcast as a queued job
   (`BroadcastNotificationCreated`), so **it needs the queue worker**.

Both are sent only after the order change is committed. A failed broadcast is
logged (`Order state broadcast failed` / `Order notification delivery failed`) and
never turns a saved order change into a failed request.

## What happens if something is down

### Reverb is down

- Orders, status changes, payments and handovers still work and are saved. Nothing
  is lost.
- Customers on the tracking page see "Connecting" at first. After 10 seconds without
  a connection they see a reconnecting notice; after 60 seconds, a message with a
  refresh button. While the connection is down the page retries every 15 seconds and
  re-reads the order each time, so the status still updates, just more slowly.
  Coming back online or returning to the tab retries at once.
- The notification bell falls back to its 60-second check, so new notifications
  appear late rather than instantly.
- Staff screens show the connection status. They do not get new orders pushed, so
  staff need the Refresh button until Reverb is back.
- The spec's "within 5 seconds" requirement (T07, T08) is not met while Reverb is
  down.

### The queue worker is down (Reverb up)

- Order events still arrive live, because they do not use the queue. The tracking
  page and staff screens behave normally.
- Customer notifications are still saved and still show up through the bell's
  60-second check, but the instant push waits in the queue. When the worker starts
  again it sends the backlog. Customers may then get several bell updates at once.
- Watch the queue length (`jobs` table or Redis) and `failed_jobs`.

### Both are down

The app works as a request-and-refresh system: everything is saved, tracking
updates every 15 seconds, the bell every 60 seconds, and staff refresh by hand.

## Checking it after a deploy

1. `php artisan about`: broadcasting should show `reverb`, and the queue a real
   connection.
2. Open an order's tracking page as the customer and confirm the live indicator says
   live.
3. Accept the order from the manager screen and confirm the customer page changes
   within a few seconds, without a reload.
4. Mark it ready from the kitchen while the customer is on another page, and confirm
   the bell count goes up within a few seconds.
