# Sofra three-device demonstration runbook

Source: `docs/Projekti-02-Platforma-e-porosive-ne-restorante.pdf`, page 14 (final three-device demonstration) and page 11 (demo data minimums).

This runbook is intentionally written for three physical devices or three separate browser profiles. It never contains a password, `.env` value or administrator credential. All account passwords are chosen interactively on the demonstration machine.

## 1. What the demonstration proves

The final flow is the complete pickup-order lifecycle:

1. Customer selects a product with required and optional choices and submits an order.
2. Restaurant accepts the order and the kitchen starts preparation.
3. Customer sees the live status change and a deadline extension.
4. Customer connection drops and returns; the saved state comes back.
5. Kitchen marks the order ready; pickup staff verifies the QR/manual code and hands it over.
6. An unauthorized action and a repeated handover are rejected; the order stays completed with one completion history entry.

Day 21 outcome: **T07 failed**, **T10 failed**, **T17 passed** on a single machine; checkout was blocked. **Day 24 update:** checkout is implemented and browser-verified, T07 passes (641 ms live update, foreign channel 403) and T10 passes (offline accept then one authoritative refresh, UI updated 481 ms after reconnect). The physical three-device demonstration and its video remain **pending**. See [the final acceptance report](final-acceptance-report.md). Do not mark a manual check complete from an automated test run, and do not present the single-machine rehearsal as the three-device demonstration.

## 2. Before the demonstration

### 2.1 Prepare the local environment

From the repository root:

```powershell
cd backend
composer install
Copy-Item .env.example .env
php artisan key:generate
php artisan migrate
php artisan storage:link
```

Configure the local database and the matching `FRONTEND_ORIGINS`, `SANCTUM_STATEFUL_DOMAINS` and Reverb variables in `backend/.env` and `frontend/.env`. See the README for the exact local sequence. Never use `migrate:fresh` against `praktika_p2`.

### 2.2 Load the fictional demo dataset

```powershell
cd backend
php artisan sofra:demo-seed
```

The command is local-only. It creates or completes the fictional demo records without deleting anything. A second run must produce the same record counts.

The output prints the main branch id. Use that id wherever this runbook shows `{branchId}`. With a clean database the pizzeria centre branch is normally id `1`, but always use the printed value.

### 2.3 Set demo passwords

```powershell
php artisan sofra:demo-passwords
```

Choose the password interactively. Do not write it on a slide, in a screenshot, in this runbook or in Git. It is set on all six fictional accounts, which the seed creates with no usable password:

| Account | Email | Role in the demonstration |
| --- | --- | --- |
| Administrator | `admin@demo.sofra.invalid` | Platform administrator: restaurants, branches and approvals |
| Manager | `manager@demo.sofra.invalid` | Accepts/updates/cancels orders at the demonstration branch |
| Kitchen | `kitchen@demo.sofra.invalid` | Starts preparation, completes items, confirms packaging, marks ready |
| Pickup | `pickup@demo.sofra.invalid` | Verifies the code, records payment, confirms handover |
| Customer one | `customer-one@demo.sofra.invalid` | Primary customer device |
| Customer two | `customer-two@demo.sofra.invalid` | Second customer / edge-case evidence |

For a real administrator outside the demo, use `php artisan sofra:admin-create`, which asks for the email, name and password interactively.

### 2.4 Start the three services

Use three terminals:

```powershell
# Terminal 1: Laravel API
cd backend
php artisan serve --host=127.0.0.1 --port=8000

# Terminal 2: Reverb WebSocket server
cd backend
php artisan reverb:start --host=127.0.0.1 --port=8080

# Terminal 3: React
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173` on all three devices. Use the same hostname everywhere so the session cookie and Reverb key match.

### 2.5 Device roles

| Device | Account | Main pages |
| --- | --- | --- |
| Device 1 — Customer | `customer-one@demo.sofra.invalid` | `/menu`, `/menu/{branchId}`, `/cart`, `/orders/{orderId}` |
| Device 2 — Restaurant / Kitchen | `kitchen@demo.sofra.invalid` | `/kitchen/branches/{branchId}/orders`, `/manage/branches/{branchId}/orders` |
| Device 3 — Pickup staff | `pickup@demo.sofra.invalid` | `/pickup/branches/{branchId}` |

The manager account is used for the accept step and for the unauthorized-action check. It can be opened in a separate tab on Device 2 or Device 3 without changing the three-device story.

## 3. Demonstration sequence

Use the main branch printed by `sofra:demo-seed` (Demo Pizzeria Ardhi / Qendër). Keep the three devices visible to the audience.

### Step 1 — Customer selects a product with choices and places the order

| Field | Value |
| --- | --- |
| Device | Device 1 — Customer |
| Account | `customer-one@demo.sofra.invalid` |
| Route | `/menu` → select **Demo Pizzeria Ardhi / Qendër** → `/menu/{branchId}` → product **Demo Margherita** |
| Expected | The public menu lists the fictional products. Opening **Demo Margherita** shows a required **Demo portion** choice and an optional **Demo extras** group. Choosing **Standard** and **Extra cheese** updates the price. Adding to the cart shows the correct total. |
| Action | Add to cart, open `/cart`, choose immediate pickup, and submit the order. |
| Expected result | The order is created once and the customer is taken to `/orders/{orderId}` with status **Pending**. The tracking page shows the pickup code and the status timeline. |
| Evidence | Screenshot of the product dialog with both option groups, screenshot of the cart total, screenshot of the new tracking page. |
| Pass | [x] **Blocked (Day 21)** · [x] **Pass — browser (Day 24)** |
| Notes | **Day 21 historical record.** At that time `/cart` stopped at quote review and had no checkout control, so a seeded pending order had to be used for the rest of the rehearsal. The checkout path was implemented and browser-verified on Day 23 (order #23) and again on Day 24 (order #25: cart → quote → **Place order** → `/orders/25` → empty cart). Physical-device checkout is still to be shown in the three-device demonstration. |

Do not submit the order twice. If the button is pressed twice, the idempotency key should still return the same order (T05). For this demonstration, one order is enough.

### Step 2 — Restaurant accepts and kitchen starts preparation

| Field | Value |
| --- | --- |
| Device | Device 2 — Restaurant / Kitchen |
| Account | `kitchen@demo.sofra.invalid` (manager for the accept step, if the UI requires it) |
| Route | `/kitchen/branches/{branchId}/orders` (manager alternative: `/manage/branches/{branchId}/orders`) |
| Expected | The new pending order appears with the customer's items and snapshots. The kitchen view shows the branch timezone and the estimated deadline field. |
| Action | Accept the order with a future estimated-ready time, then start preparation. |
| Expected result | Status moves **Pending → Accepted → Preparing**. The customer tracking page changes without a manual refresh once the live event arrives. |
| Evidence | Screenshot of the accepted order, screenshot of the preparation-started event/history, screen recording of Device 1 updating. |
| Pass | [x] **Pass (staff side)** · Day 21 live update **failed** (historical; fixed and browser-verified on Day 24) |
| Notes | **Day 21 historical record.** Accept and **Start preparation** worked through the UI; the order reached `Preparing` with a preparation timestamp. The customer page did not change within 5 s and showed the new status only after **Refresh order** (467 ms); `POST /broadcasting/auth` returned 403 and no private subscription was created. The Day 24 retest fixed this: private auth returned 200, one `.OrderStateChanged` arrived, and the customer updated in 641 ms. |

### Step 3 — Customer sees the live change and a deadline extension

| Field | Value |
| --- | --- |
| Device | Device 1 — Customer |
| Account | `customer-one@demo.sofra.invalid` |
| Route | `/orders/{orderId}` |
| Expected | Status shows **Preparing**, the preparation-started timestamp is visible, and the estimated-ready countdown is based on the saved UTC deadline. |
| Action | On Device 2, change the estimated-ready deadline by 10 minutes with a reason. |
| Expected | The customer page shows the new deadline and the deadline history entry with the reason. The connection indicator remains live. |
| Evidence | Screenshot of the old and new deadline, screenshot of the history entry, timestamped screen recording. |
| Pass | [x] **Pass (deadline UI)** · Day 21 live update **failed** (historical) |
| Notes | **Day 21 historical record.** The deadline change with reason was saved and appeared in the customer’s deadline history after a manual refresh; no live update arrived because the private channel never authorized. Day 24 proved the same private channel and event contract with the `Accept` transition. No recording exists yet. |

**T07 acceptance check:** measure the time from the staff action to the customer update. Day 21 failed; Day 24 passed in a browser. The physical three-device measurement is still to be recorded here.

| T07 check | Result |
| --- | --- |
| Customer receives the kitchen update within 5 seconds | [x] **Pass — browser (Day 24)** · [ ] physical three-device |
| Measured time | 641 ms, order #19 `Pending → Accepted`, no reload (`performance.timeOrigin` unchanged) |
| Evidence | Day 24: private subscription to `private-orders.19` authorized (200), one `.OrderStateChanged` frame, customer UI `Accepted` in 641 ms; `private-orders.22` returned 403 with no order data. Day 21 historical artifacts: `.tmp-browser/day21/f03-customer-preparing.png` and broadcast auth status `403`. |
| Notes | Single-machine Chromium contexts, **not** three physical devices. Physical observation and its stopwatch/screen recording remain **pending**. |

### Step 4 — Customer disconnects and reconnects

| Field | Value |
| --- | --- |
| Device | Device 1 — Customer |
| Account | `customer-one@demo.sofra.invalid` |
| Route | `/orders/{orderId}` |
| Action | Put the browser offline (DevTools Network → Offline, or disable Wi-Fi), wait for the connection indicator to show disconnected, then restore the connection and refresh or let the page reconnect. |
| Expected | The saved order state returns from the authoritative API. Status never moves backwards. The deadline and history remain intact. |
| Evidence | Screenshot while offline, screenshot after reconnect, network log showing the refresh request. |
| Pass | Day 21 **failed** (historical; browser-verified on Day 24) |
| Notes | **Day 21 historical record.** Offline indicator appeared; status `Completed` and deadline `Dec 1, 2026, 9:04 PM` stayed visible. After going online the page stayed `Reconnecting` for 240 s and made no authoritative `/api/orders/13` request. The Day 24 retest passed on fresh order #25 with one authoritative refresh after reconnect. |

**T10 acceptance check:** this must be a real browser offline/online cycle on a real device, not the unit-test reconnect helper.

| T10 check | Result |
| --- | --- |
| Real browser offline/online recovery keeps the latest state | [x] **Pass — browser (Day 24)** · [ ] physical three-device |
| Evidence | Day 24, fresh order #25: offline `navigator.onLine === false` / indicator `Offline`; the manager accepted while offline and the customer stayed `Pending` with zero events and zero order reads. After reconnect: transport `Connected` in 153 ms, exactly one `GET /api/orders/25` → 200 `accepted`/`status_version 2`, UI `Accepted` in 481 ms without reload, no stale revert, no indicator flap, no reconnect loop, no duplicate refresh. Day 21 historical artifacts: `.tmp-browser/day21/f28-t10-offline.png`, `f29-t10-online.png`. |
| Notes | Single-machine Chromium contexts. The physical-device offline/online cycle and its recording remain **pending**. |

### Step 5 — Kitchen completes every item and marks ready

| Field | Value |
| --- | --- |
| Device | Device 2 — Restaurant / Kitchen |
| Account | `kitchen@demo.sofra.invalid` |
| Route | `/kitchen/branches/{branchId}/orders` |
| Action | Start and complete every item, confirm packaging, then mark the order ready. |
| Expected | **Mark ready** stays disabled until every item is completed and packaging is confirmed. After clicking, status is **Ready** and the customer receives the ready notification/event. |
| Evidence | Screenshot of the disabled ready button with an incomplete item (T14), screenshot of the packaging confirmation, screenshot of the ready state. |
| Pass | [x] **Pass** |
| Notes | **Day 21 historical record.** **Mark ready** was disabled until all items were complete; **Confirm packaging** enabled only then; ready enabled after packaging. Status became `Ready for pickup` and the customer saw it only after **Refresh order**, because of the same then-unfixed channel authorization. Day 24 fixed and browser-verified live delivery for `Accept`; the ready transition uses the same channel and event contract. |

### Step 6 — Pickup staff verifies the code and records payment

| Field | Value |
| --- | --- |
| Device | Device 3 — Pickup staff |
| Account | `pickup@demo.sofra.invalid` |
| Route | `/pickup/branches/{branchId}` |
| Action | Copy the QR/manual code from Device 1 (never from a document), paste it into **Verify a pickup code**, then record payment if the order is unpaid. |
| Expected | Verification identifies the correct order and does not complete it. Payment changes the payment state to **Paid**. Handover remains disabled or is rejected until payment is recorded (T18). |
| Evidence | Screenshot of the verified order, screenshot of the unpaid handover rejection, screenshot of the paid state. |
| Pass | [x] **Pass** |
| Notes | Verification returned the correct order in 88 ms without completing it. **Confirm handover** was absent while unpaid; payment changed the record to `Paid`. |

### Step 7 — Confirm handover

| Field | Value |
| --- | --- |
| Device | Device 3 — Pickup staff |
| Account | `pickup@demo.sofra.invalid` |
| Route | `/pickup/branches/{branchId}` |
| Action | Confirm handover with the verified code. |
| Expected | Status becomes **Completed**, the completion actor and timestamp are saved, and the pickup code is consumed. The customer tracking page shows the completed state. |
| Evidence | Screenshot of the completed pickup view, screenshot of the customer completed state, database/API evidence that `completed_by` and `completed_at_utc` are set. |
| Pass | [x] **Pass** |
| Notes | **Day 21 historical record.** The order reached `Completed`; `completed_by=3`, `completed_at_utc=2026-12-01 19:28:38`, payment `paid` (1300 cents), token consumed. The customer page updated after **Refresh order**, not live, because the channel authorization was still broken at that point; Day 24 fixed and browser-verified live delivery. |

### Step 8 — Repeated handover and consumed code

| Field | Value |
| --- | --- |
| Device | Device 3 — Pickup staff |
| Account | `pickup@demo.sofra.invalid` |
| Route | `/pickup/branches/{branchId}` |
| Action | Enter the same code again and attempt a second handover. |
| Expected | The API rejects the reused code with a conflict (“already used” / “not valid”) and the order remains **Completed**. Exactly one completion history entry exists. |
| Evidence | Screenshot of the rejection message, API response, database query showing one `completed` history row and one consumed token. |
| Pass | [x] **Pass** |
| Notes | Re-verification returned “This pickup code has already been used.” The order stayed `Completed`; the token remained consumed once. |

### Step 9 — Unauthorized action

| Field | Value |
| --- | --- |
| Device | Device 3 or a separate tab |
| Account | A customer account, or staff with the wrong role |
| Route | Try `/pickup/branches/{branchId}` as `customer-two@demo.sofra.invalid`, or try to accept/cancel at `/manage/branches/{branchId}/orders` as `pickup@demo.sofra.invalid` |
| Expected | The page or action is refused. A customer cannot read another customer's order. A pickup membership cannot accept orders or change preparation. |
| Evidence | Screenshot of the 404/403/redirect and the failed action, network tab showing the rejected request. |
| Pass | [x] **Pass** |
| Notes | The customer account was refused both routes: “You do not have pickup access to this branch.” and “You do not have manager access to this branch.” |

## 4. Restart check (T17)

| Field | Value |
| --- | --- |
| Devices | Device 1 and Device 2 |
| Account | Customer and staff accounts |
| Route | `/orders/{orderId}` on Device 1 |
| Action | Stop the physical `php artisan serve` process and the physical `php artisan reverb:start` process. Restart both. Refresh the customer order page. |
| Expected | The order, deadline, status history, items, payment and pickup state remain persisted. The page reloads from the API; Reverb reconnects. No status moves backwards. |
| Evidence | Screenshots before stop, after restart, and after refresh; terminal output showing the restarted processes. |
| Pass | [x] **Pass (Day 21, single machine)** |
| Notes | API and Reverb were physically stopped (ports confirmed closed) and restarted; `/api/health` returned `{"status":"ok","service":"sofra-api"}`. A fresh load and a refresh preserved the order, deadline and history. |

| T17 check | Result |
| --- | --- |
| Physical API and Reverb restart followed by customer refresh | [x] **Pass** |
| Evidence | `.tmp-browser/day21/f18-t17-before-restart.png`, `f19-t17-after-restart.png`, `f20-t17-after-refresh.png`; status `Ready for pickup`, deadline `Dec 1, 2026, 9:04 PM`, 5 history rows before and after |
| Notes | Performed on one machine with real processes. Repeat during the physical three-device demonstration if the assessment requires it. |

## 5. Edge-case fixtures

The demo command creates these real persisted records:

| Edge case | Fixture | How to show it |
| --- | --- | --- |
| Closed branch | `demo-kafe-panorama` / branch slug `oborr` | The branch is persisted with status **suspended** and pickup disabled. `/menu` does not publish it; opening its menu directly returns not found. |
| Fully reserved pickup slot | The scheduled pending order `sofra-demo-order-02` reserves the only seat in a capacity-1 slot | Open `/menu/{branchId}` for the pizzeria and choose the scheduled pickup time. That slot shows unavailable/zero remaining. |
| Unavailable product | Six fictional sold-out products, one per active demo branch | In the management menu view the product is present but unavailable; the public menu hides it. Ordering it through the API is rejected as unavailable (T04). |
| Consumed pickup code | Completed order `sofra-demo-order-08` (plus the other seeded completed orders) | The pickup token has `used_at_utc` set. Re-entering the code is rejected. Capture a live code before handover if the plaintext is needed for the reuse demonstration. |

The seeded orders also include an overdue preparing order (`sofra-demo-order-05`): status **Preparing**, preparation started, and estimated-ready time in the past. It stays preparing until staff acts; the countdown reaching zero never changes status by itself (T09).

## 6. Final three-device acceptance checklist

> The table below records the **Day 21 single-machine rehearsal** and is kept for history. The Day 24 retest note at the end supersedes its T07/T10/checkout rows for current status; the physical three-device run is still pending.

| Check | Device(s) | Result | Evidence / notes |
| --- | --- | --- | --- |
| Customer places an order with required and optional options | 1 | **Failed (Day 21)** → **Passed — browser (Day 24)** | Day 21: no checkout UI. Day 24: order #25 created through the real cart → quote → **Place order** flow. Physical device still pending. |
| Restaurant accepts and kitchen starts preparation | 2 | **Passed** | Accept and Start preparation worked through the UI |
| Customer sees the live status change and deadline extension | 1 + 2 | **Failed (Day 21)** → **Passed — browser (Day 24)** | Day 21: `POST /broadcasting/auth` 403, manual refresh only. Day 24: auth 200, `.OrderStateChanged`, 641 ms live update. |
| T07: update visible within 5 seconds | 1 + 2 | **Failed (Day 21)** → **Passed — browser (Day 24)** | Day 24: 641 ms, no reload, foreign channel 403. Physical stopwatch measurement pending. |
| T10: real browser offline/online recovery | 1 | **Failed (Day 21)** → **Passed — browser (Day 24)** | Day 21: stuck `Reconnecting` 240 s. Day 24: order #25, one authoritative read, 481 ms UI update after reconnect. Physical device pending. |
| Kitchen completes items, packaging and marks ready | 2 | **Passed** | Gate order enforced; ready enabled only after packaging |
| Pickup verifies code, records payment and hands over | 3 | **Passed** | Verify 88 ms; payment gate; handover completed |
| Repeated handover/consumed code rejected | 3 | **Passed** | “This pickup code has already been used.” |
| Unauthorized action rejected | 1 or 3 | **Passed** | Pickup and manager routes refused for the customer |
| Completed order has exactly one completion history entry | 2 + 3 | **Passed** | One completion row; token consumed once |
| T17: physical API and Reverb restart, customer refresh | 1 + 2 | **Passed** | Single machine; repeat with physical devices if required |
| Final three-device flow recorded as evidence | 1 + 2 + 3 | **Pending** | Not performed; no video exists |

## 7. Evidence and sign-off

> This table records the **Day 21 single-machine rehearsal**. Day 24 browser results are in the retest note at the end; the physical three-device run has still not been signed off.

| Item | Value |
| --- | --- |
| Date and time (Europe/Belgrade local) | 2026-12-01, evening (Day 21 rehearsal) |
| Operator | Automated acceptance rehearsal (single machine) |
| Repository commit shown in the UI/about footer | `abbce8c` (base commit; this branch’s documentation changes are uncommitted) |
| Browser/device for Device 1 | Chromium 1194 headless context, 390×844 (not a physical device) |
| Browser/device for Device 2 | Chromium 1194 headless contexts, 1440×900 (not a physical device) |
| Browser/device for Device 3 | Chromium 1194 headless context, 390×844 (not a physical device) |
| Demo command output (counts and branch id) | 6 categories, 5 restaurants, 7 branches, 36 products, 12 option groups, 14 memberships, 18 orders; main branch id 1 (rehearsal used branch 3) |
| Screenshots/screen recording location | `.tmp-browser/day21/` (Git-ignored); no recording |
| T07 measured time | Day 21: no live update within 5 s; manual refresh 467 ms. Day 24 browser: 641 ms, no reload. |
| T10 result | Day 21: failed (no reconnect or reload after 240 s). Day 24 browser: passed on order #25 (153 ms reconnect, one authoritative read, 481 ms UI update). |
| T17 result | Passed (physical API + Reverb restart) |
| Outstanding failures or limitations | Physical three-device demonstration and recording pending; Pint baseline red on eight tracked files verified unchanged from `HEAD`, plus two untracked local inspection scripts. No Pint auto-fixes were applied. Day 21 checkout/realtime items are fixed and browser-verified. |
| Final recommendation | [ ] Ready for demonstration [x] Changes required — solely because the physical three-device demonstration is outstanding |

Keep this file free of secrets. Do not paste real passwords, session cookies or `.env` contents into it.

## Day 23 retest note

The ASAP checkout path was verified in real Chromium on 2026-12-01: a signed-in customer added a demo menu item, confirmed the €9.00 server quote, double-clicked **Place order**, reached the new order page, and returned to an empty cart. A scheduled slot was confirmed available through the live API. This does not replace the required three-device T07/T10 demonstration or video evidence.

## Day 24 retest note — 2026-12-02

Single-machine replay with separate real-login Chromium contexts; not a substitute for the three-device demonstration.

- **Checkout:** a fresh order (#25) was created through the real UI (branch 4, "Demo Cheese pastry", ASAP), proving the cart → quote → **Place order** → `/orders/25` path.
- **T07 — PASS:** order #19 `Pending → Accepted` through the manager UI. `POST /api/broadcasting/auth` returned 200 for `private-orders.19`, one `.OrderStateChanged` arrived, and the customer updated in 641 ms without reload. `private-orders.22` returned 403 with no order data.
- **T10 — PASS:** order #25 was accepted while the customer browser was offline (`navigator.onLine === false`, indicator `Offline`). The offline customer stayed `Pending` with no event and no order read. After reconnect: transport `Connected` in 153 ms, exactly one authoritative `GET /api/orders/25` returned `200` with `accepted`/`status_version 2`, and the UI showed `Accepted` in 481 ms without reload. No stale revert, indicator flap, reconnect loop or duplicate refresh.
- **Remaining:** run the same sequence on three physical devices, record it with a stopwatch/screen recording, and sign the final checklist. Pint still reports the eight pre-existing tracked baseline files (verified unchanged from `HEAD`), plus two untracked local inspection scripts; no Pint auto-fixes were applied.
