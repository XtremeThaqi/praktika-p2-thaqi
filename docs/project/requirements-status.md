# Requirements status: Projekti 02

Every requirement in `docs/project/Projekti-02.pdf` (version 1.2), checked against the code on `main` on 6 December 2026, and checked again on 20 December 2026.

**Done** = built and working. **Partly** = some of it is built. Frontend pages are in `frontend/src/pages`, backend code in `backend/app`.

**After the deadline.** The spec grades `main` as it was on 6 December 2026 at 23:59. The second check found two rows that were marked Done here but were only partly built on that date: the kitchen could not change the ready time, and the suggested ready time ignored the dishes' own preparation times. Both were fixed on 20 December 2026, after the deadline, and are marked that way below. It also found three rows that should have said Partly: the restaurant profile page, the README architecture and profile editing.

## 1. Objectives

| Requirement | Status | Where |
| --- | --- | --- |
| Real orders with products, options, quantities and server-checked prices | Done | `POST /api/orders`, `CartQuoteController`, `CartPage` |
| Live tracking without reloading | Done | `OrderTrackingPage`, `private-orders.{id}` (641 ms in T07) |
| Clear pickup time and minutes left | Done | `OrderTrackingPage`, `lib/order-tracking.ts` |
| Staff check the code and hand over once | Done | `PickupOrdersPage`, `/api/pickup/.../verify` and `/handover` |
| Staff reach only their own branches | Done | Branch policies, `routes/channels.php`, `ChannelAuthorizationTest` |

## 2. Users and roles

| Requirement | Status | Where |
| --- | --- | --- |
| Visitors browse, search and filter without an account | Done | `/`, `/menu`, `/menu/:id` |
| Customer: own orders, cancel while pending, pickup code | Done | `AccountPage`, `OrderTrackingPage`, `CancelOrderDialog`, `PickupCodePanel` |
| Customer: manage the profile | Partly | `AccountPage`, `PATCH /api/auth/profile`: the name can be changed; the email and password can't |
| Manager: branch profile, menu, hours, capacity | Done | `BranchManagementPage`, `MenuManagementPage` |
| Manager: staff | Done | `BranchStaffPage`: add by email, change role and station, turn access off and on |
| Manager: overview and reports | Done | `BranchOverviewPage`, `BranchReportsPage` |
| Manager: accept and reject orders | Done | `ManagerOrdersPage` |
| Kitchen: orders by branch or station, items | Done | `KitchenOrdersPage` |
| Kitchen: change the ready time | Partly on 6 Dec; fixed 20 Dec 2026, after the deadline | Until then only the manager could. Now "Change ready time" on every kitchen ticket, `PATCH /api/kitchen/branches/{branch}/orders/{order}/estimated-ready-at`: same rules and history as the manager's change, kitchen staff of that branch only (a station cook only for orders with their items). `OrderManagementTest` |
| Pickup: ready orders, check code, record payment, hand over | Done | `PickupOrdersPage` |
| Admin: approve and suspend restaurants | Done | `RestaurantManagementPage` |
| Admin: restaurant types | Done | `BusinessCategoriesPage` (`/admin/categories`); deactivated, never deleted |
| Admin: user accounts | Done | `AdminUsersPage` (`/admin/users`): suspend with a reason, reactivate |
| Admin: platform overview | Done | `AdminOverviewPage` (`/admin/overview`) |
| Sign-up creates customers only; staff roles come from managers and admins | Done | `AuthController::register`, `StaffMembershipManager` |
| Role changes and admin actions are logged | Done | `AuditLog` |
| Restaurant A's staff can't see or change restaurant B's orders | Done | `OrderManagementTest`, `ChannelAuthorizationTest` |

## 3. Restaurants, menu and cart

| Requirement | Status | Where |
| --- | --- | --- |
| Search by restaurant or dish | Done | `HomePage` → `/menu?search=` |
| Filter by type, city and open now; sort and pagination on the server | Done | `GET /api/public/branches`, `PublicDiscoveryFilterTest`, `PublicOpenNowTest` |
| Restaurant info: hours, address, contact, pickup instructions | Done | `PublicMenuPage` header, `BranchPickupCard` |
| Choosing a branch | Done | The menu page lists the restaurant's other branches |
| Dishes: name, description, photo or fallback, category, price, availability | Done | `ProductMedia` |
| Option groups with min, max and required; choices with a price | Done | `ProductDetailDialog`, `CartQuoteController` |
| Ingredients and allergens; a note up to 500 characters | Done | `ProductDetailDialog` |
| One branch per cart; switching asks first | Done | `ProductDetailDialog` |
| Different options make separate lines | Done | `lib/cart-domain.ts` |
| Quantity, subtotal and total before confirming | Done | `CartPage` |
| Server re-checks prices, options, hours and availability | Done | `CartQuoteController`, `OrderPlacementTest` (T04) |
| €6 + €2 + €1 = €9, two cost €18; a changed price is refused | Done | `CartQuoteTest` (T03) |

## 4. Orders and status rules

| Requirement | Status | Where |
| --- | --- | --- |
| Seven statuses, each set by the right role; no skipping or going back | Done | `OrderWorkflow`, `OrderManagementTest` |
| Reject only pending orders, with a reason | Done | `ManagerOrdersPage` |
| Customer cancels while pending; manager cancels later with a reason | Done | `OrderTrackingPage`, `ManagerOrdersPage` |
| ASAP or a scheduled slot, by hours and capacity | Done | `CartPage`, `/api/public/branches/{id}/pickup-slots` |
| Slots reserved safely; cancelling frees the place | Done | `MariaDbOrderConcurrencyTest` (T06) |
| Requested time shown apart from the confirmed time | Done | `OrderTrackingPage` |
| Past or closed-hours slots refused | Done | `OrderPlacementTest` |
| Pay at pickup; payment recorded before handover | Done | `PickupHandoverTest` (T18) |

## 5. Kitchen, ready time and notifications

| Requirement | Status | Where |
| --- | --- | --- |
| Kitchen cards with items, options, notes, pickup time, time left | Done | `KitchenOrdersPage` |
| Filters, sorting by deadline, late orders marked | Done | `KitchenOrdersPage` |
| Dishes assigned to stations; stations finish their items | Done | `MenuManagementPage`, `KitchenOrdersPage` |
| "Ready" only after every item and packaging | Done | `OrderManagementTest` (T14) |
| Staff set the ready time from a suggestion based on the dishes' times, prepared in parallel | Partly on 6 Dec; fixed 20 Dec 2026, after the deadline | Until then the suggestion used only the branch's default time. Now `suggested_prep_minutes` in every staff order is the longest `prep_minutes` of its dishes (not the sum), or the branch default when no dish has one; used by `ManagerOrdersPage` and `KitchenOrdersPage`. `OrderManagementTest`, `frontend/tests/order-workflow.test.mjs` |
| At zero it says "waiting for an update", never "ready" | Done | `OrderManagementTest` (T09) |
| Every ready-time change keeps the reason, author and old value | Done | `ReadyTimeHistory` |
| Live updates on private channels within 5 seconds | Done | `OrderStateChanged` (T07) |
| No request every second; connection indicator; old events never move the status back | Done | `LiveIndicator`, `status_version` (T10) |
| Saved notifications that can be marked read, including "Ready" and "Pickup time changed" | Done | `NotificationCenter`, `/api/notifications` |

## 6. Design and user experience

| Requirement | Status | Where |
| --- | --- | --- |
| Wolt Kosova compared; own name and look | Done | [design-system.md](../frontend/design-system.md) |
| Public pages: home, search, restaurant profile, branch choice, menu, dish detail | Partly | No separate restaurant profile page; the menu page's header does that job |
| Customer pages: sign-in, cart, time choice, tracking, history, profile | Done | `AuthPage`, `CartPage`, `OrderTrackingPage`, `AccountPage` |
| Restaurant pages: overview, orders, kitchen, pickup, menu, stations, staff, hours, capacity | Done | `/manage`, `/kitchen` and `/pickup` pages |
| Admin pages: approval, types, users, overview | Done | `/admin` pages |
| Tracking shows status and ready time first | Done | `OrderTrackingPage` |
| Pickup code: random, no personal data, can't be reused | Done | `PickupToken`, `PickupHandoverTest` (T13) |
| Phone, tablet and desktop; labelled forms; status in words; visible focus | Done | Checked at 360–1440 px |
| Loading, empty, closed, error, offline, rejected, late and sold-out states | Done | `PublicMenuPage`, `CartPage`, `OrderTrackingPage` |
| Double clicks blocked in the UI and the backend | Done | Disabled buttons, idempotency keys (T05) |

## 7. Technology and data

| Requirement | Status | Where |
| --- | --- | --- |
| React, Laravel, MySQL | Done | MariaDB locally (MySQL-compatible) |
| WebSockets on private channels, sent after saving | Done | Reverb, `DB::afterCommit` |
| The proposed tables; ER diagram and migrations | Done | [er-diagram.md](../database/er-diagram.md), `backend/database/migrations` |
| Orders keep a copy of names, prices and options; money in cents | Done | `OrderPlacementTest` (T16) |
| Times stored in UTC, shown in local time | Done | `Europe/Belgrade` |

## 8. Security and reliability

| Requirement | Status | Where |
| --- | --- | --- |
| Hashed passwords; secrets only in `.env` | Done | `.env.example` has none |
| Validation and authorisation on every endpoint and channel | Done | [security-review.md](../security/security-review.md) |
| Photo uploads checked (JPEG/PNG/WebP, 5 MB, 6000 px) | Done | Menu management |
| Notes shown as text, never HTML | Done | React escaping |
| Rate limits on sign-in, ordering and code checks | Done | `auth-login`, `order-create`, `pickup-verify` |
| Same retry gives the same order; a different payload is refused | Done | `IdempotencyKey` (T05) |
| Two staff acting at once: the second is refused | Done | `status_version` (T12) |
| Slot and order saved in one transaction; handover happens once | Done | T06, T13 |
| Audit of status, ready time, cancellation and handover | Done | `OrderStatusHistory`, `ReadyTimeHistory` |
| Dishes and branches with history are deactivated, not deleted | Done | Menu and branch management |
| A suspended branch takes no new orders | Done | `BranchManagementController` |
| A restart keeps every order | Done | T17 |

## 9. Demo data

| Requirement | Status | Where |
| --- | --- | --- |
| 5 types; a restaurant with 2 branches | Done | 6 types, 5 restaurants, Demo Pizzeria Ardhi with 2 branches |
| 30 dishes, 6 option groups | Done | 36 dishes, 12 groups |
| Admin, 2 customers, staff with different roles | Done | Six accounts with no password until `sofra:demo-passwords` |
| 15 orders in different states | Done | 18 orders: every status, ASAP and scheduled, one late |
| Closed branch, full slot, sold-out dish, used code | Done | See the [demo runbook](../operations/demo-runbook.md#edge-cases-in-the-demo-data) |
| Marked as demo; allowed photos; no real personal data | Done | "Demo …" names, `.invalid` emails, CC0 photos |

## 10. Test scenarios T01–T18

Done. All 18 are in the [acceptance-test matrix](../testing/acceptance-test-matrix.md) and passed on 6 December 2026.

## 11. Reports and optional extensions

| Requirement | Status | Where |
| --- | --- | --- |
| Manager reports per branch and period: orders, revenue, top dishes, average time to ready, late orders, cancelled and rejected | Done | `BranchReportsPage`, [branch-reports.md](../api/branch-reports.md) |

The optional extensions (online payment, automatic time prediction, push and email, offers, reviews, "I've arrived") were not built.

## 12. Delivery

| Requirement | Status | Where |
| --- | --- | --- |
| README: install, demo accounts, how to start everything | Done | [README](../../README.md) |
| README: architecture | Partly on 6 Dec (one paragraph, no diagram); diagram added 20 Dec 2026, after the deadline | [README](../../README.md#architecture) |
| Screenshots | Done | 11 in `docs/screenshots/`, all shown in [setup.md](../operations/setup.md) |
| Migrations, seeders, `.env.example`, ER, API docs, test report | Done | `backend/`, `docs/` |
| Production processes (Reverb, queue worker) | Done | [deployment-notes.md](../operations/deployment-notes.md) |
| Demo and a 7–10 minute presentation | Partly | The three-device demo was done on 2 December; video and slides are made outside the repo |
| Branches merged to `main` through pull requests | Done | Every change, with a merge commit after CI |

## Still open

- No separate restaurant profile page (section 6).
- Profile editing covers the name only, not the email or password (section 2).
- The demo video and presentation slides are made outside the repo (section 12).

## Fixed after the deadline (20 December 2026)

- The kitchen changes the ready time from its own screen (sections 2 and 5).
- The suggested ready time comes from the longest dish in the order, with the branch default as a fallback (section 5).
- An architecture diagram in the README (section 12).
