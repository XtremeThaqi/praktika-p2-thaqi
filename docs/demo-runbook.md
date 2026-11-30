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

Manual observations T07 (5-second live update), T10 (real browser offline/online recovery) and T17 (physical API/Reverb restart) are **pending** until they are actually performed here. Do not mark them complete from an automated test run.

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

### 2.3 Create the administrator and set demo passwords

```powershell
php artisan sofra:admin-create
php artisan sofra:demo-passwords
```

Choose both passwords interactively. Do not write them on a slide, in a screenshot, in this runbook or in Git. The five fictional accounts are:

| Account | Email | Role in the demonstration |
| --- | --- | --- |
| Manager | `manager@demo.sofra.invalid` | Accepts/updates/cancels orders at the demonstration branch |
| Kitchen | `kitchen@demo.sofra.invalid` | Starts preparation, completes items, confirms packaging, marks ready |
| Pickup | `pickup@demo.sofra.invalid` | Verifies the code, records payment, confirms handover |
| Customer one | `customer-one@demo.sofra.invalid` | Primary customer device |
| Customer two | `customer-two@demo.sofra.invalid` | Second customer / edge-case evidence |

The platform administrator is created separately through the CLI. Its email is chosen by the operator and is not part of the seeded dataset.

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
| Pass | [ ] Pass [ ] Fail |
| Notes | |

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
| Pass | [ ] Pass [ ] Fail |
| Notes | |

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
| Pass | [ ] Pass [ ] Fail |
| Notes | |

**T07 acceptance check:** measure the time from the kitchen action to the customer update. Record the stopwatch value here.

| T07 check | Result |
| --- | --- |
| Customer receives the kitchen update within 5 seconds | [ ] Pass [ ] Fail |
| Measured seconds | |
| Evidence | |
| Notes | This is a physical three-device observation, not an automated test. Keep it **pending** until performed. |

### Step 4 — Customer disconnects and reconnects

| Field | Value |
| --- | --- |
| Device | Device 1 — Customer |
| Account | `customer-one@demo.sofra.invalid` |
| Route | `/orders/{orderId}` |
| Action | Put the browser offline (DevTools Network → Offline, or disable Wi-Fi), wait for the connection indicator to show disconnected, then restore the connection and refresh or let the page reconnect. |
| Expected | The saved order state returns from the authoritative API. Status never moves backwards. The deadline and history remain intact. |
| Evidence | Screenshot while offline, screenshot after reconnect, network log showing the refresh request. |
| Pass | [ ] Pass [ ] Fail |
| Notes | |

**T10 acceptance check:** this must be a real browser offline/online cycle on a real device, not the unit-test reconnect helper.

| T10 check | Result |
| --- | --- |
| Real browser offline/online recovery keeps the latest state | [ ] Pass [ ] Fail |
| Evidence | |
| Notes | Keep **pending** until performed. |

### Step 5 — Kitchen completes every item and marks ready

| Field | Value |
| --- | --- |
| Device | Device 2 — Restaurant / Kitchen |
| Account | `kitchen@demo.sofra.invalid` |
| Route | `/kitchen/branches/{branchId}/orders` |
| Action | Start and complete every item, confirm packaging, then mark the order ready. |
| Expected | **Mark ready** stays disabled until every item is completed and packaging is confirmed. After clicking, status is **Ready** and the customer receives the ready notification/event. |
| Evidence | Screenshot of the disabled ready button with an incomplete item (T14), screenshot of the packaging confirmation, screenshot of the ready state. |
| Pass | [ ] Pass [ ] Fail |
| Notes | |

### Step 6 — Pickup staff verifies the code and records payment

| Field | Value |
| --- | --- |
| Device | Device 3 — Pickup staff |
| Account | `pickup@demo.sofra.invalid` |
| Route | `/pickup/branches/{branchId}` |
| Action | Copy the QR/manual code from Device 1 (never from a document), paste it into **Verify a pickup code**, then record payment if the order is unpaid. |
| Expected | Verification identifies the correct order and does not complete it. Payment changes the payment state to **Paid**. Handover remains disabled or is rejected until payment is recorded (T18). |
| Evidence | Screenshot of the verified order, screenshot of the unpaid handover rejection, screenshot of the paid state. |
| Pass | [ ] Pass [ ] Fail |
| Notes | |

### Step 7 — Confirm handover

| Field | Value |
| --- | --- |
| Device | Device 3 — Pickup staff |
| Account | `pickup@demo.sofra.invalid` |
| Route | `/pickup/branches/{branchId}` |
| Action | Confirm handover with the verified code. |
| Expected | Status becomes **Completed**, the completion actor and timestamp are saved, and the pickup code is consumed. The customer tracking page shows the completed state. |
| Evidence | Screenshot of the completed pickup view, screenshot of the customer completed state, database/API evidence that `completed_by` and `completed_at_utc` are set. |
| Pass | [ ] Pass [ ] Fail |
| Notes | |

### Step 8 — Repeated handover and consumed code

| Field | Value |
| --- | --- |
| Device | Device 3 — Pickup staff |
| Account | `pickup@demo.sofra.invalid` |
| Route | `/pickup/branches/{branchId}` |
| Action | Enter the same code again and attempt a second handover. |
| Expected | The API rejects the reused code with a conflict (“already used” / “not valid”) and the order remains **Completed**. Exactly one completion history entry exists. |
| Evidence | Screenshot of the rejection message, API response, database query showing one `completed` history row and one consumed token. |
| Pass | [ ] Pass [ ] Fail |
| Notes | The seeded completed order `sofra-demo-order-08` is an additional consumed-code example. Its plaintext code is intentionally not recoverable from the UI after use; capture a code before handover for the live reuse attempt. |

### Step 9 — Unauthorized action

| Field | Value |
| --- | --- |
| Device | Device 3 or a separate tab |
| Account | A customer account, or staff with the wrong role |
| Route | Try `/pickup/branches/{branchId}` as `customer-two@demo.sofra.invalid`, or try to accept/cancel at `/manage/branches/{branchId}/orders` as `pickup@demo.sofra.invalid` |
| Expected | The page or action is refused. A customer cannot read another customer's order. A pickup membership cannot accept orders or change preparation. |
| Evidence | Screenshot of the 404/403/redirect and the failed action, network tab showing the rejected request. |
| Pass | [ ] Pass [ ] Fail |
| Notes | The platform administrator is allowed to do these actions by design; use a non-admin account for this check. |

## 4. Restart check (T17)

| Field | Value |
| --- | --- |
| Devices | Device 1 and Device 2 |
| Account | Customer and staff accounts |
| Route | `/orders/{orderId}` on Device 1 |
| Action | Stop the physical `php artisan serve` process and the physical `php artisan reverb:start` process. Restart both. Refresh the customer order page. |
| Expected | The order, deadline, status history, items, payment and pickup state remain persisted. The page reloads from the API; Reverb reconnects. No status moves backwards. |
| Evidence | Screenshots before stop, after restart, and after refresh; terminal output showing the restarted processes. |
| Pass | [ ] Pass [ ] Fail |
| Notes | Keep **pending** until performed with the real processes. |

| T17 check | Result |
| --- | --- |
| Physical API and Reverb restart followed by customer refresh | [ ] Pass [ ] Fail |
| Evidence | |
| Notes | Keep **pending** until performed. |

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

| Check | Device(s) | Result | Evidence / notes |
| --- | --- | --- | --- |
| Customer places an order with required and optional options | 1 | [ ] Pass [ ] Fail | |
| Restaurant accepts and kitchen starts preparation | 2 | [ ] Pass [ ] Fail | |
| Customer sees the live status change and deadline extension | 1 + 2 | [ ] Pass [ ] Fail | |
| T07: update visible within 5 seconds | 1 + 2 | [ ] Pass [ ] Fail | |
| T10: real browser offline/online recovery | 1 | [ ] Pass [ ] Fail | |
| Kitchen completes items, packaging and marks ready | 2 | [ ] Pass [ ] Fail | |
| Pickup verifies code, records payment and hands over | 3 | [ ] Pass [ ] Fail | |
| Repeated handover/consumed code rejected | 3 | [ ] Pass [ ] Fail | |
| Unauthorized action rejected | 1 or 3 | [ ] Pass [ ] Fail | |
| Completed order has exactly one completion history entry | 2 + 3 | [ ] Pass [ ] Fail | |
| T17: physical API and Reverb restart, customer refresh | 1 + 2 | [ ] Pass [ ] Fail | |
| Final three-device flow recorded as evidence | 1 + 2 + 3 | [ ] Pass [ ] Fail | |

## 7. Evidence and sign-off

| Item | Value |
| --- | --- |
| Date and time (Europe/Belgrade local) | |
| Operator | |
| Repository commit shown in the UI/about footer | |
| Browser/device for Device 1 | |
| Browser/device for Device 2 | |
| Browser/device for Device 3 | |
| Demo command output (counts and branch id) | |
| Screenshots/screen recording location | |
| T07 measured time | |
| T10 result | |
| T17 result | |
| Outstanding failures or limitations | |
| Final recommendation | [ ] Ready for demonstration [ ] Changes required |

Keep this file free of secrets. Do not paste real passwords, session cookies or `.env` contents into it.
