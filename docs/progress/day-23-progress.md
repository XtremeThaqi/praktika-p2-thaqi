# Day 23–24 — Final pre-PR acceptance verification

Date: 2026-12-02 (Europe/Paris)
Branch: `feat/final-acceptance`
Base commit: `abbce8c`

## Day 23 retest results

- Backend: `204 passed, 3 skipped, 1918 assertions`.
- Frontend: `37 passed`; lint clean; production build passed with the existing chunk-size warning.
- `git diff --check`: passed (pre-existing LF/CRLF warnings only).
- Pint: failed on the same eight pre-existing files listed in the acceptance report.
- Real Chromium checkout: passed for ASAP pickup. A signed-in customer added "Demo Vegetarian pizza", received the server quote of €9.00, double-clicked Place order, was redirected to a new order, and the cart was empty after success.

## Day 24 addendum — CSRF 419 diagnosed and T07 browser-verified

### CSRF diagnosis

The previous `auth_failed_419` was not a CSRF defect. Browser instrumentation of `window.fetch` showed the production authorizer attempting:

`http://127.0.0.1:8000http://127.0.0.1:8000/api/broadcasting/auth`

`request()` in `frontend/src/lib/api.ts` already prefixes the API base URL, but `frontend/src/lib/realtime.ts` passed it an absolute URL. The resulting string is not a valid URL, so `fetch` rejected before any network request was emitted. The page therefore reported `Live updates: Connected` (the WebSocket transport was up) while no `/api/broadcasting/auth` request ever ran and the private channel never subscribed.

### Fix and regression

- `frontend/src/lib/realtime.ts` now calls `request(BROADCAST_AUTHORIZATION_PATH, …)` with a relative path and no duplicated base URL.
- `frontend/src/lib/realtime-auth.ts` exports `BROADCAST_AUTHORIZATION_PATH = '/api/broadcasting/auth'`.
- New `frontend/tests/realtime-auth.test.mjs` covers the relative path invariant, authorizer delegation, invalid-payload rejection and payload validation.
- `frontend/tests/realtime-harness.mjs` is the single maintainable Playwright harness. It logs in through the real frontend form in separate customer and manager contexts, observes the application's own network requests, WebSocket frames and visible UI, and performs the negative authorization probe. Obsolete duplicate harness/diagnostic scripts were removed.

### T07 browser result — PASS

- Order: `#19` (branch 4, customer `customer@demo.sofra.invalid`), initial status `Pending`.
- Private subscription: `POST /api/broadcasting/auth` returned `200` for `private-orders.19`.
- Staff action: manager accepted order #19 through `/manage/branches/4/orders`.
- Event: one `.OrderStateChanged` frame received over the customer socket.
- Customer UI: `Pending` → `Accepted` in **641 ms** without a reload (`performance.timeOrigin` unchanged).
- Unauthorized channel: `private-orders.22` (another customer) returned **403** with no `auth` signature and no order data.
- No 419 occurred once the production authorizer URL was valid.

### Day 24 addendum II — T10 browser-verified

- Fresh order **#25** was created through the real customer checkout UI (branch 4, "Demo Cheese pastry", ASAP). Initial status `Pending`, `Live updates: Connected`.
- `customerContext.setOffline(true)` produced `navigator.onLine === false` and the visible indicator `Offline`.
- The manager accepted order #25 through the real staff queue while the customer was offline. The staff card moved to `Accepted` and the acceptance was persisted.
- The offline customer stayed on `Pending` for the 2-second hold: no `OrderStateChanged` frame and no `GET /api/orders/25`.
- After `customerContext.setOffline(false)`: transport reported `Connected` in **153 ms**, exactly one authoritative `GET /api/orders/25` returned `200` with `status: "accepted"` and `status_version: 2`, and the customer UI showed `Accepted` **481 ms** after reconnect.
- No reload: `performance.timeOrigin` unchanged. No stale status reverted to `Pending`. The indicator stayed `Connected` (no flap), one socket opened, one authoritative read in 8 s — no reconnect or refresh loop.

### Checks after the fixes

- Backend: `204 passed, 3 skipped, 1918 assertions`.
- Frontend: `41 passed, 0 failed`; lint clean; build succeeds (existing chunk-size warning only).
- `git diff --check`: clean (pre-existing LF/CRLF warnings only).
- The physical three-device demonstration/video remains pending.

## Remaining limitations

- The physical three-device demonstration and recording.

## Recommendation

**CHANGES REQUIRED — only the physical demonstration remains.** T07 and T10 both pass in a real browser with private-channel authorization, live delivery, rejected unauthorized subscription and offline/online recovery without a stale status. The physical three-device demonstration/video has not been performed.
