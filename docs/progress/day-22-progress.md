# Day 22 — Progress log

## Overview
This branch `feat/final-acceptance` (base `abbce8cc9d0836c09b707fa58754e0a5eebbeb1a`) addresses the three Day 21 blockers:
1. **Customer checkout** — UI implemented in `CartPage.tsx`; requires real-browser verification.
2. **Private-channel (Reverb) authorization** — Route changed from `/broadcasting/auth` to `/api/broadcasting/auth` with `auth:sanctum` middleware; custom Pusher authorizer via `request()` helper sends XSRF credentials.
3. **Browser reconnect recovery** — `shouldAttemptTransportReconnect` guard + `attemptTransportReconnect()` on `online` + `currentTransportStatus()` check ensures exactly one authoritative refresh after a genuine reconnect.

## Changes since Day 21

### Backend
- `backend/bootstrap/app.php`: switched from `withRouting(channels: ...)` to `withRouting(...)->withBroadcasting(channels: ..., ['prefix' => 'api', 'middleware' => ['api', 'auth:sanctum']])`, yielding `POST /api/broadcasting/auth` under `api` + `auth:sanctum`.
- `backend/tests/Feature/ChannelAuthorizationTest.php`: updated all `/broadcasting/auth` → `/api/broadcasting/auth`; added `test_broadcasting_auth_route_is_registered_once_under_the_api_prefix`.
- `backend/tests/Feature/DebugAuthTest.php`: updated `/broadcasting/auth` → `/api/broadcasting/auth`.
- `backend/tests/Feature/SecurityHardeningTest.php`: updated `/broadcasting/auth` → `/api/broadcasting/auth`.

### Frontend (lib/)
- `frontend/src/lib/api.ts`: added `code` field to `ApiError` constructor; updated `pickupSlots` to append `?signal` AbortSignal.
- `frontend/src/lib/realtime-auth.ts` (new): `createChannelAuthorizer` factory returning a `ChannelAuthorizerGenerator` that delegates to `request()` with `ensureCsrf()` so the Sanctum session cookie and XSRF token travel with the authorizer POST.
- `frontend/src/lib/realtime.ts`: replaced `authEndpoint + withCredentials: true` + deprecated `auth.headers` with `authorizer: createChannelAuthorizer(...)`. Added `online()` helper, `shouldAttemptTransportReconnect()` guard (2 s minimum interval), `attemptTransportReconnect()`, `currentTransportStatus()` via `client.connectionStatus()`, and `visibilitychange`-triggered reconnect. Connection state labels now read accurately: `connected`, `reconnecting`, `offline`, `unconfigured`.

### Frontend (pages)
- `frontend/src/pages/CartPage.tsx`: full checkout UI with auth prompt, quote-gated submit, ASAP/scheduled slot picker, price acknowledgement, idempotency key reuse on retry / rotation on payload change, single-submit guard, cart cleared only after 201, navigate to `/orders/{id}`, error mapping (401/409/422/429), price-change acknowledgement, and "No order will be placed…"/"ordering is coming next" removed.

### Documentation
- `docs/testing/acceptance-test-matrix.md`: T07 row updated to note the auth fix; T10 row updated to note the reconnect guard; verification summary shows 204 passed; manual checks updated.
- `docs/testing/final-acceptance-report.md`: F2 marked "Fixed" (private-channel authorization); F3 marked "Fixed" (reconnect recovery); verification shows 204 passed; remediation items 2 & 3 completed at automated level; final recommendation updated.
- `docs/progress/day-22-progress.md` (new): this file.
- `README.md`: final recommendation text and current status updated to reflect fixes.

## Verification Results

| Check | Result |
| --- | --- |
| `php artisan test --compact` | **204 passed, 3 skipped, 1918 assertions** |
| `php vendor/bin/pint --test` | **Failed** on 8 pre-existing files (unchanged) |
| `npm test` | **35 passed, 0 failed** |
| `npm run lint` | Clean |
| `npm run build` | Succeeds (Vite chunk-size warning only) |
| `git diff --check` | Clean |

## Remaining open items

1. **Real-browser verification** — the checkout UI in `CartPage.tsx` must be exercised in a real Chromium browser under `.tmp-browser/`, with screenshots and timings, to close the "customer order placement" blocker.
2. **Physical three-device demonstration** — the script in `docs/operations/demo-runbook.md` must be run on three separate devices; video evidence captured. The single-machine rehearsal cannot substitute.
3. **Pint baseline** — the eight pre-existing Pint failures remain; decide whether to fix them or record an explicit, reviewed exception.

## Next steps

- Run real Chromium checkout, private-channel subscription, and offline/online reconnect tests under `.tmp-browser/`.
- Capture timings/screenshots; update `docs/testing/final-acceptance-report.md` and `docs/testing/acceptance-test-matrix.md` with new evidence.
- Execute the three-device demo script; update recommendation if all pass.
- Resolve the Pint baseline.
