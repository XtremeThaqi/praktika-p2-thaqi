# Day 12 progress

## Broadcasting and authorization

Laravel 12 registers the channel route file from the application booted callback. `Broadcast::channel()` stores each callback on the broadcaster that is default at that time; changing `broadcasting.default` later does not move those registrations. PHPUnit therefore boots with a Reverb connection configured by dummy test-only credentials. Channel authorization tests call `/broadcasting/auth` through the normal HTTP path and do not require a Reverb server.

Ordinary order workflow tests fake `OrderStateChanged`, so they never make an outbound broadcast request. Broadcasting tests exercise post-commit publication separately. `TestDatabaseSafety` and the isolated SQLite/MariaDB test configuration remain unchanged, and no real application credentials are used.

## Order state and tracking

- `OrderStateChanged` publishes minimal lifecycle data to the customer, branch manager, branch kitchen and relevant station channels.
- `OrderStatePublisher` schedules publication with `DB::afterCommit`; failed transport is logged without turning a committed mutation into a failed response.
- Customer order endpoints return a bounded tracking projection with status history, ready-time history, item snapshots and safe payment status.
- Customer, manager and kitchen pages refresh from authorized API projections after realtime events and after reconnection.
- Request sequencing and subscription reference counting prevent stale responses and duplicate transport subscriptions from overwriting current state.

## Verification

- Backend: 148 passed, 2 skipped (isolated MariaDB concurrency tests unavailable).
- Frontend realtime tests: 16 passed.
- Frontend production build: passed; Vite reports one existing-style bundle-size warning.

## Phase 5 boundary

Day 12 does not complete every Phase 5 requirement. Persistent in-app notifications/read state, QR or pickup-token generation and verification, payment recording before handover, and atomic one-time completion remain outstanding. The three-browser Reverb demonstration is also still pending.

## Manual demonstration

1. Copy the backend and frontend example environment files. Keep the local Reverb key, host, port and HTTP scheme aligned.
2. Start the API with `php artisan serve --host=127.0.0.1 --port=8000`.
3. Start Reverb with `php artisan reverb:start --host=127.0.0.1 --port=8080`.
4. Start Vite with `npm run dev -- --host 127.0.0.1 --port 5173`.
5. In three browser profiles, sign in as the customer, authorized manager and authorized kitchen user. Open the customer order page, manager queue and kitchen queue.
6. Verify acceptance, preparation start, deadline change and ready events reach the intended views within five seconds; take the Reverb connection offline and restore it, then confirm the API refresh restores the authoritative state.
7. Verify an unauthorized user receives a rejected channel authorization and that duplicate or delayed events never move the displayed status backwards.

This procedure is prepared but has not been executed in this environment.
