# Final presentation outline — Days 21–24

Target: **7–10 minutes of talk + 3–5 minutes of live demonstration**. This outline reflects the Day 24 state: checkout, T07 and T10 are browser-verified on a single machine; the physical three-device demonstration was completed on 2026-12-02 across three devices. See [`final-acceptance-report.md`](../testing/final-acceptance-report.md) for the evidence.

> Say clearly in the talk which evidence is browser-based (single machine) and which is physical-device (completed on 2026-12-02). Do not present the single-machine rehearsal as the three-device demonstration.

## Talk (8–9 minutes)

### Slide 1 — Title and scope (0:30)

- Sofra: restaurant pickup ordering platform.
- Project 02, Shkolla Digjitale Lipjan.
- Goal: browse a branch menu, build a pickup cart, then manage the order from acceptance to handover.
- Status honestly: full customer journey and live realtime updates work and are browser-verified; the physical three-device demonstration was completed on 2026-12-02.

### Slide 2 — The problem and the users (0:45)

- Three roles: customer, restaurant/kitchen staff, pickup staff.
- One order passes through pending → accepted → preparing → ready → completed.
- The hard parts: one-time pickup codes, payment before handover, concurrent staff actions, and keeping each screen on the authoritative server state.

### Slide 3 — Architecture (1:15)

- Laravel 12 API, React 19 + TypeScript + Vite, MySQL/MariaDB.
- Sanctum session cookies for the browser; role-scoped memberships per branch.
- Reverb for private order events; API projections remain authoritative.
- One diagram: browser → API → database, with Reverb as the notification path and not the source of truth.
- Point out the deliberate rule: an event triggers a reload; it never invents state.

### Slide 4 — Data and invariants (1:15)

- Restaurants → branches → menus → products/options; orders store name and price snapshots.
- Pickup slots with capacity; one reservation per successful order.
- `status_version` gives monotonic history; rejected/cancelled transitions are terminal.
- One-time pickup token stored as a hash and encrypted payload; verification does not complete an order.
- Payment record must exist before handover; handover consumes the token once.

### Slide 5 — Quality evidence (1:15)

- Backend SQLite: **204 passed, 3 skipped** (MariaDB-only tests under SQLite), **1,918 assertions**.
- Backend full MariaDB suite: **207 passed, 0 skipped, 1,951 assertions**; MariaDB `ChannelAuthorizationTest` 7 passed, 28 assertions.
- Frontend: **41 passed**; lint **0 warnings/0 errors across 58 files**; production build **passed** with one non-blocking chunk-size warning (main JS 636.43 kB, gzip 179.76 kB).
- MariaDB concurrency tests cover last-slot races, concurrent acceptance and double handover.
- Security tests cover cross-customer, cross-branch and inactive-membership access.
- Physical three-device demonstration completed on 2026-12-02: checkout, order acceptance, kitchen preparation, pickup handover, realtime updates (T07: 641 ms live update, foreign channel 403; T10: 153 ms transport reconnect, one authoritative read, 481 ms UI update), and offline-to-online recovery all verified across three devices. Pint baseline: eight tracked files fail the style gate and were verified unchanged from `HEAD` (plus two untracked local inspection scripts); the fix-or-exception decision is still open and no auto-fixes were applied.

### Slide 6 — What the browser rehearsal proved (1:15)

- **Checkout:** the customer picked a dish, confirmed the server quote, placed the order through the UI, and landed on the order page with an empty cart (orders #23 and #25).
- **Staff lifecycle:** accept, start/complete items, packaging gate, ready, pickup verification, payment before handover, handover, duplicate-code rejection and unauthorized checks all worked through the UI.
- **T07 — PASS:** order #19 `Pending → Accepted` through the manager UI; private auth 200, one `.OrderStateChanged`, customer updated in **641 ms** without reload; foreign channel 403.
- **T10 — PASS:** order #25 accepted while the customer browser was offline; the offline screen stayed `Pending` with no events; after reconnect the transport recovered in **153 ms**, exactly one authoritative read returned `accepted`/v2, and the UI showed `Accepted` in **481 ms** without reload or stale revert.
- **T17 — PASS:** API + Reverb restart preserved order and deadline.
- Be explicit: these ran in separate Chromium contexts on **one machine**, not three devices.

### Slide 7 — Remaining work and recommendation (1:00)

- Run the physical three-device demonstration script from `docs/operations/demo-runbook.md` if a fresh assessment is required; all prior browser and automated evidence is already on record.
- Decide the Pint baseline (dedicated formatting change or reviewed exception).
- Recommendation: **CHANGES REQUIRED** — Pint baseline decision unresolved; software scope is otherwise verified and the physical three-device demonstration was completed on 2026-12-02.

### Slide 8 — Close (0:30)

- What is solid: domain rules, persistence, role separation, pickup/payment controls, checkout, realtime delivery and reconnect recovery.
- What is next: the physical demonstration and the Pint decision.
- Invite questions.

## Live demonstration (3–5 minutes)

### Preconditions

- Fresh `praktika_p2_demo` seeded with `php artisan sofra:demo-seed` (never against `praktika_p2`).
- API, Reverb and Vite running; three devices plus a manager/pickup tab as needed for re-verification.
- Demo passwords chosen interactively; never displayed.
- Start from a fresh order created through the real checkout UI; do not reuse a mutated rehearsal order.

### Sequence

1. **Customer (60 s).** Sign in, add a dish with options, show the server quote, place the order, land on the tracking page showing `Pending`.
2. **Manager (45 s).** Open the branch queue, accept the order with a future estimate. Point out the status and saved deadline.
3. **Customer (20 s).** Show the live update arriving without a refresh; measure it with the stopwatch. (T07)
4. **Offline/reconnect (45 s).** Put the customer device offline, have the manager accept/advance, show the offline indicator and that the stale state does not jump. Restore the connection and show the single authoritative refresh and correct status with no backwards step. (T10)
5. **Kitchen (60 s).** Show **Mark ready** disabled, complete every item, confirm packaging, show ready enabled, then mark ready.
6. **Pickup (60 s).** Verify the live pickup code from the customer device. Show handover unavailable while unpaid, record payment, confirm handover, then re-enter the same code and show the “already used” rejection.
7. **Authorization (30 s).** Open a pickup or manager route as the customer and show the access refusal.

### Fallbacks

- **No live update:** do not claim it. Note it as a deviation, click **Refresh order**, and state that the API remains authoritative.
- **No pending order:** create one through the checkout UI; do not insert rows manually.
- **Reverb or API restart needed:** use the T17 script in `docs/operations/demo-runbook.md`; show the health endpoint before and after.
- **Time short:** skip the deadline change and restart; keep checkout → accept → live update → offline/reconnect → pickup.

## Q&A preparation

- **Why do the automated tests not count as the manual checks?** Backend tests prove event generation and rules; they do not run a browser with cookies, a WebSocket and a network transition. T07/T10 are browser/manual checks.
- **Is the realtime defect fixed?** Yes. The Day 21 failure was a malformed doubled authorizer URL in `realtime.ts`; the relative-path fix restored private authorization and is covered by a regression test.
- **How is recovery after reconnect guaranteed?** The online event triggers one guarded transport reconnect; only a genuine transition to connected triggers one authoritative refresh, and older responses cannot overwrite newer state.
- **How is double handover prevented?** Token consumption plus a database transition and completion history; the MariaDB concurrency test runs two independent workers.
- **How is cross-branch access prevented?** Membership checks on every management, kitchen and pickup route, plus private-channel authorization callbacks.
- **Why is Pint red?** Eight files predate this branch and were not touched; it is style-only, and the fix-or-exception decision is documented as open.

## Do not claim in the presentation

- That the physical three-device demonstration or its video already exists.
- That the browser rehearsal is physical-device evidence.
- That the repository-wide Pint gate passes.
- That final acceptance is complete while the demonstration is outstanding.

## Slide assets to prepare

- One architecture diagram.
- One status-flow diagram: pending → accepted → preparing → ready → completed, with rejected/cancelled branches.
- One screenshot of the kitchen ready gate and one of the pickup payment gate (redact codes).
- One screenshot of the checkout confirmation step.
- One small results table: 204 SQLite / 207 MariaDB backend tests, 41 frontend tests, lint and build passed, T07/T10 browser PASS, physical three-device demonstration completed on 2026-12-02, Pint baseline open.
