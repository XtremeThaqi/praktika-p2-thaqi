# Live-update checks: T07 and T10

The two scenarios that need a real browser, because they depend on WebSockets and the network.

| Scenario | Result |
| --- | --- |
| **T07**: a staff change is visible to the customer within 5 seconds | Passed: 641 ms, no reload |
| **T10**: the connection drops and comes back without the status going backwards | Passed: one fresh read, UI updated 481 ms after reconnecting |

Both were run in Chromium with separate signed-in windows for the customer and the manager, and again on three devices on 2 December 2026 (no video was saved).

## T07

1. The customer opened order #19 (status `Pending`).
2. The manager accepted it in the staff screen.
3. The private channel `private-orders.19` was authorised (200) and one update arrived.
4. The customer's page showed "Accepted" after 641 ms, without reloading.
5. Joining another customer's channel, `private-orders.22`, was refused with 403.

## T10

1. The customer opened a new order, #25, and the browser was switched offline. The page showed "Offline".
2. The manager accepted the order. The offline customer still saw `Pending`, with no events and no requests.
3. When the network came back, the live connection reconnected in 153 ms; the page read the order once (`accepted`, version 2) and showed "Accepted" after 481 ms.
4. No reload, no jump back to the old status and no reconnect loop.

## The bug that was fixed

At first T07 failed: the browser said "Connected", but no update arrived. The cause was a doubled URL in `frontend/src/lib/realtime.ts`, so the channel login request was never sent. It now uses a relative path.

## Test files

- `frontend/tests/realtime-auth.test.mjs`: the channel login path and authoriser
- `frontend/tests/realtime-state.test.mjs`: connection states, reconnect and old responses
- `frontend/tests/realtime-harness.mjs`: the browser scenario (`SOFRA_SCENARIO=t07` or `t10`), signing in through the real login form
