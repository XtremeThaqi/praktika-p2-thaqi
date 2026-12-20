# Demo runbook: three devices

The script for the final demonstration (pages 11 and 14 of the project PDF). It follows one order from the customer to the kitchen to the pickup counter. Passwords are never written here; they're chosen on the demo machine.

## Before you start

1. Install and configure the project as in [setup.md](setup.md). Never run `migrate:fresh` on `praktika_p2`.
2. Load the demo data and set one password for the six demo accounts. Rebuild shortly before the demo, because order times are relative to when you seed.

   ```powershell
   cd backend
   php artisan sofra:demo-seed
   php artisan sofra:demo-passwords
   ```

3. Start the API, Reverb and Vite (each in its own terminal):

   ```powershell
   cd backend; php artisan serve --port=8000
   cd backend; php artisan reverb:start --port=8080
   cd frontend; npm run dev
   ```

4. Open `http://127.0.0.1:5173` on every device. Use the same host name everywhere.

`sofra:demo-seed` prints the main branch ID (normally `1`, Demo Pizzeria Ardhi, Qendër). Use it wherever this page says `{branchId}`.

## Devices

| Device | Account | Pages |
| --- | --- | --- |
| 1, customer | `customer-one@demo.sofra.invalid` | `/menu`, `/cart`, `/orders/{orderId}` |
| 2, restaurant | `manager@demo.sofra.invalid` and `kitchen@demo.sofra.invalid` | `/manage/branches/{branchId}/orders`, `/kitchen/branches/{branchId}/orders` |
| 3, pickup counter | `pickup@demo.sofra.invalid` | `/pickup/branches/{branchId}` |

`customer-two@demo.sofra.invalid` is used for the refused action at the end.

## The demonstration

| Step | Device | Do | You should see |
| --- | --- | --- | --- |
| 1. Order with options | 1 | Open Demo Pizzeria Ardhi, choose **Margherita** with the required **Portion** and an optional **Extra**, add it to the cart and place an ASAP order | One order, status **Pending**, on the tracking page |
| 2. Accept and start | 2 | As manager, accept with a ready time; as kitchen, start preparing | Device 1 changes to **Accepted**, then **Preparing**, without reloading (T07) |
| 3. Later ready time | 2 | As kitchen ("Change ready time" on the ticket) or as manager, move the ready time by 10 minutes and give a reason | Device 1 shows the new time and the reason in its history (T08) |
| 4. Offline and back | 1 | Switch the network off, wait for "Offline", switch it back on | The latest status comes back; it never jumps backwards (T10) |
| 5. Ready | 2 | Complete every item, confirm packaging, mark ready | "Ready" is only possible after every item and packaging (T14); Device 1 shows **Ready** with the pickup code |
| 6. Check and pay | 3 | Type the code from Device 1, then record payment | The right order appears; handover is refused before payment (T18) |
| 7. Hand over | 3 | Confirm the handover | The order is **Completed** on both devices |
| 8. Refused actions | 3 | Enter the same code again; open the pickup page as `customer-two` | "This pickup code has already been used."; the customer has no access (T11, T13) |

Note for recording: the "Change ready time" dialog suggests a fresh time; it doesn't show the current one.

## Restart check (T17)

Stop `php artisan serve` and `php artisan reverb:start`, start them again and refresh the customer's order page. The order, ready time, history and payment are all still there.

## Edge cases in the demo data

| Case | Where |
| --- | --- |
| Closed branch | Demo Kafe Panorama, branch "Oborr (i mbyllur)": suspended, not listed on `/menu`, its menu returns not found |
| Full pickup slot | A scheduled demo order takes the only place in a capacity-1 slot; that slot shows 0 places |
| Sold-out dishes | Six dishes, one per active branch: shown as "Sold out" and can't be ordered (T04) |
| Used pickup code | The completed demo orders: their codes are already used |
| Late order | One preparing order whose ready time has passed. It stays "Preparing" until staff act (T09). |

## Last run

The three-device demonstration was done on 2 December 2026 and every step passed; no video was saved. On 6 December the whole script was run again in the browser with real sign-ins and passed.
