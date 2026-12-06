# Requirements status: Projekti 02

Every requirement in `docs/project/Projekti-02.pdf` (version 1.2), checked against the code on
`main` on 6 December 2026, after the last feature merge (#38). **Done** = built and working.
**Partly** = some of it is built. **Missing** = not built. Optional extensions (section 11)
are listed at the end and are not required.

Paths: frontend pages are in `frontend/src/pages`, backend in `backend/app`.

## 1. Objectives

| Requirement | Status | Where |
| --- | --- | --- |
| Real orders: saved with products, options, quantities and server-checked prices | Done | `POST /api/orders` (`OrderController`), `CartQuoteController`, `CartPage` |
| Live tracking: customer sees preparation start and deadline changes without reload | Done | `OrderTrackingPage`, `OrderStateChanged` on `private-orders.{id}` (measured about 1.5–2 s) |
| Clear deadline: estimated pickup time and minutes left | Done | `OrderTrackingPage` pickup-time card, `lib/order-tracking.ts` |
| Controlled handover: staff verify QR/code, confirm once | Done | `PickupOrdersPage`, `/api/pickup/.../verify`, `/handover` |
| Business isolation: staff reach only their branches | Done | membership checks in every staff controller, `routes/channels.php`, `ChannelAuthorizationTest` |

## 2. Users and roles

| Requirement | Status | Where |
| --- | --- | --- |
| Visitor browses restaurants, branches and menus without an account | Done | `/`, `/menu`, `/menu/:id` |
| Visitor searches and filters | Done | Search, type, city, open now and sort on `/menu` |
| Customer manages profile | Done | `AccountPage` (name; email is read-only) |
| Customer creates and follows only their own orders | Done | `/api/orders` scoped to the user, `AccountPage`, `OrderTrackingPage` |
| Customer cancels per the rules | Done | Pending only (`OrderWorkflow::CUSTOMER_CANCELLABLE_STATUSES`), `CancelOrderDialog` |
| Customer shows pickup code | Done | `PickupCodePanel` |
| Manager: branch profile, menu, hours, capacity | Done | `BranchManagementPage`, `MenuManagementPage`, pickup settings |
| Manager: staff | Done | `BranchStaffPage` (`/manage/branches/{id}/staff`): add by email, change role and station, turn access off and on; audited, rate limited, no email enumeration |
| Manager: overview | Done | `BranchOverviewPage`, `GET /api/manage/branches/{id}/overview` (read-only, refreshes every 30 seconds) |
| Manager: reports | Done | `BranchReportsPage` |
| Manager: accept/reject orders | Done | `ManagerOrdersPage` |
| Kitchen: branch/station orders, start, finish items, update deadline | Done | `KitchenOrdersPage` |
| Pickup: ready orders, verify code, record payment, hand over | Done | `PickupOrdersPage` |
| Admin: approve and suspend restaurants | Done | `RestaurantManagementPage`, `/api/admin/restaurants/...` |
| Admin: manage business categories | Done | `BusinessCategoriesPage` (`/admin/categories`): add, edit, deactivate and reactivate, with restaurant counts; audited; never deleted (`/api/admin/categories`) |
| Admin: manage user accounts | Done | `AdminUsersPage` (`/admin/users`): search and filter every account, suspend with a reason (signed out at once, sign-in blocked) and reactivate; audited; administrators and your own account cannot be suspended (`/api/admin/users`) |
| Admin: platform oversight | Done | `AdminOverviewPage` (`/admin/overview`): counts of restaurants, branches, live orders, accounts and restaurant types, each linking to its admin screen (`GET /api/admin/overview`, counts only) |
| Public registration creates customers only; staff roles assigned by authorized users | Done | `AuthController::register`, `StaffMembershipManager` |
| Role changes and admin actions are logged | Done | `AuditLog`, `ManagementAudit` |
| Staff of restaurant A can't read or change restaurant B's orders, even via the API | Done | Branch-scoped routes and policies; tests in `OrderManagementTest`, `ChannelAuthorizationTest` |

## 3. Restaurants, menu and cart

| Requirement | Status | Where |
| --- | --- | --- |
| Home page search by restaurant or dish | Done | `HomePage` search goes to `/menu?search=` |
| Filter by category, city and open branches | Done | `category`, `city` and `open_now` on `GET /api/public/branches` (Phase 7, items 1 and 2): chips, a city choice and an "Open now" toggle on `/menu`; cards say whether each branch is open |
| Search, sort and pagination in the backend | Done | `search`, `sort` (`name`, `dishes`) and pagination are server-side; `PublicDiscoveryFilterTest` |
| Profile shows hours, address, contact, menu, pickup instructions | Done | `PublicMenuPage` hero and `BranchPickupCard` (phone shown when the branch has one) |
| Branch choice | Done | Each branch is its own directory entry, and the menu page lists the restaurant's other locations with open or closed status (`restaurant.branches`) |
| Product: name, description, photo or fallback, category, base price, availability | Done | `ProductMedia` (plate illustration when there's no photo) |
| Option groups with min/max and required | Done | `ProductDetailDialog`, `CartQuoteController` |
| Choices with a price change | Done | Same |
| Declared ingredients/allergens; customer note with a length limit | Done | `ProductDetailDialog` (note up to 500 characters) |
| Cart holds one branch; switching asks to empty it | Done | "Replace cart and continue" in `ProductDetailDialog` |
| Different options become separate lines | Done | `lib/cart-domain.ts` (`lineKey`) |
| Quantity, subtotal and total before confirming | Done | `CartPage` |
| Server re-checks prices, options, hours and availability; changes need reconfirmation | Done | `CartQuoteController`, `OrderPlacementTest` (T04) |
| Worked example: €6 + €2 + €1 = €9, two cost €18; manipulated price refused | Done | `CartQuoteTest` (T03) |

## 4. Orders and status rules

| Requirement | Status | Where |
| --- | --- | --- |
| Seven statuses, each set by the right role | Done | `OrderWorkflow` |
| No skipping or going back; final statuses never reopen | Done | `OrderWorkflow`, `OrderManagementTest` |
| Reject only pending, with a reason | Done | `ManagerOrdersPage`, `OrderWorkflow` |
| Customer cancels while pending; manager cancels after acceptance with a reason | Done | `OrderTrackingPage`, `ManagerOrdersPage` |
| "As soon as possible" and scheduled pickup slots by hours and capacity | Done | `CartPage`, `/api/public/branches/{id}/pickup-slots` |
| Atomic slot reservation; cancel/reject releases it; concurrent requests can't overfill | Done | `MariaDbOrderConcurrencyTest` (passed 5 of 5 runs today) |
| Requested time shown separately from the confirmed time; restaurant changes are visible | Done | `OrderTrackingPage` pickup-time card, order activity |
| Past or out-of-hours slots refused | Done | `OrderPlacementTest` |
| Payment status kept separately; pay at pickup; payment recorded before handover | Done | `Payment`, `PickupOrdersPage`, `PickupHandoverTest` (T18) |

## 5. Kitchen, deadline and notifications

| Requirement | Status | Where |
| --- | --- | --- |
| Kitchen cards: number, items, options, notes, pickup time, time left | Done | `KitchenOrdersPage` |
| Filters for waiting, preparing and ready | Done | `KitchenOrdersPage` filter bar |
| Sorted by deadline, with late orders marked | Done | `KitchenOrdersPage` |
| Products assigned to stations; stations finish items | Done | `MenuManagementPage` (stations), `KitchenOrdersPage` |
| "Ready" only after every item and packaging | Done | `OrderManagementTest` (T14) |
| Staff set the deadline, suggested from product base times, with parallel work considered | Done | `suggestedEstimatedReadyLocal` in `ManagerOrdersPage` |
| Absolute `estimated_ready_at`; frontend counts down from server time | Done | `lib/order-tracking.ts` |
| At zero: "passed, waiting for an update", never "ready" | Done | `trackingSummary`, `OrderManagementTest` (T09) |
| Every deadline change keeps reason, author and previous value | Done | `ReadyTimeHistory` |
| Acceptance, start, deadline change, ready and completion on private channels, within 5 s | Done | `OrderStateChanged`; measured live in Phase 5a |
| Local countdown makes no request every second | Done | 30 s clock tick, no polling while live |
| Connection indicator; full reload on reconnect; old events never move status back | Done | `LiveIndicator`, `status_version` check, reconnect on online/visible |
| In-app notifications saved and can be marked read | Done | `NotificationCenter`, `/api/notifications` |
| Deadline-changed and "Ready" notifications (required) | Done | Both notifications; live on `private-users.{id}` since Phase 6a |

## 6. Design and user experience

| Requirement | Status | Where |
| --- | --- | --- |
| Wolt Kosova analysed with 3–5 examples; own name and identity | Done | `docs/frontend/design-system.md` |
| Public pages: home, search and filters, restaurant profile, branch choice, menu, product detail | Partly | In-page branch choice is done; there is no separate restaurant profile page, as the menu page's header serves as one |
| Customer pages: sign-up/sign-in, cart, summary, time choice, tracking, history, profile | Done | `AuthPage`, `CartPage`, `OrderTrackingPage`, `AccountPage` |
| Restaurant pages: overview, orders, kitchen, QR pickup, menu, stations, staff, hours, capacity | Done | `BranchOverviewPage` (`/manage/branches/{id}/overview`, "Përmbledhja"): orders waiting, in the kitchen, ready, late and collected today, the next six pickups, and links to every branch screen; the rest were already built |
| Admin pages: restaurant approval, categories, users, oversight | Done | Platform overview, restaurant approval, restaurant types and user accounts |
| Tracking: status and deadline first; start time, estimate, minutes, history, pickup instructions; pending says "not accepted yet"; requested vs confirmed time | Done | `OrderTrackingPage` |
| QR: random token unlike the public ID, no personal data, scanning alone doesn't close the order, no reuse | Done | `PickupToken`, `PickupHandoverTest` (T13) |
| Works on phone, tablet and desktop; labelled forms with errors by the field; status in text, not just colour; visible keyboard focus | Done | Checked at 360–1440 px |
| States: loading, empty menu, closed restaurant, network error, live disconnect, rejected order, overdue deadline | Done | Across `PublicMenuPage`, `CartPage`, `OrderTrackingPage` |
| State: sold-out product | Done | Sold-out dishes stay on the menu, labelled "Sold out", and cannot be opened or added; the header counts them; the cart and order still refuse them |
| Double click blocked in the UI and the backend | Done | Disabled buttons; idempotency keys (T05) |

## 7. Technology and data

| Requirement | Status | Where |
| --- | --- | --- |
| React, Laravel, MySQL | Done | MariaDB locally (MySQL-compatible) |
| WebSocket with authorised private channels; events after commit | Done | Reverb, `routes/channels.php`, `DB::afterCommit` |
| Proposed entities | Done | All exist as models/tables (item preparation is `OrderItemPreparationEvent`) |
| ER diagram and migrations | Done | `docs/database/er-diagram.md`, `backend/database/migrations` |
| Orders keep a copy of name, price and options; amounts in whole cents | Done | `OrderPlacementTest` (T16) |
| Times stored in UTC, shown in local time | Done | Shown in the branch timezone (`Europe/Belgrade`, the IANA zone used for Kosovo) |

## 8. Security and reliability

| Requirement | Status | Where |
| --- | --- | --- |
| Hashed passwords; secrets in `.env`, not Git | Done | `.env.example` has no secrets |
| Server validation and authorisation on every endpoint and channel | Done | `docs/security/security-review.md` |
| Photo upload checks type and size | Done | JPEG/PNG/WebP, 5 MB, max 6000 px |
| Notes treated as text | Done | Escaped by React; never rendered as HTML |
| Rate limits on sign-in, ordering and code checks | Done | `throttle:auth-login`, `order-create`, `pickup-verify` |
| Customer data shown only to staff who need it | Done | Branch-scoped staff payloads |
| Idempotency key: same retry returns the same order; a different payload is refused | Done | `IdempotencyKey`, T05 |
| Status conflicts use locking/versions; stale second action refused | Done | `status_version`, T12 |
| Slot reservation and order creation in one transaction | Done | T06 |
| Handover is atomic; completed orders can't be handed over again | Done | T13 |
| Live updates only after a successful save | Done | `DB::afterCommit` |
| Author and time kept for status, deadline, cancellation and handover | Done | `OrderStatusHistory`, `ReadyTimeHistory` |
| Products and branches with history are deactivated, not deleted | Done | Menu and branch management |
| Suspending a branch stops new orders; active orders stay manageable | Done | `BranchManagementController` suspend |
| Restart keeps orders; after reconnect the customer sees the saved state | Done | T17 |

## 9. Demo data

| Requirement | Status | Where |
| --- | --- | --- |
| 5 business types; one restaurant with 2 branches | Done | 6 types, 5 of them with restaurants; 5 restaurants, 2 of them with 2 branches; branches in Lipjan and Prishtinë (`FoundationDemoSeeder`) |
| 30 products, 6 option groups, required and optional choices | Done | 36 products, 12 groups; 18 required and 12 optional group assignments (`MenuDemoSeeder`) |
| Administrator, 2 customers, staff with different roles in 2 restaurants | Done | `admin@demo.sofra.invalid`, two customers and staff in all five restaurants are seeded with no usable password; `sofra:demo-passwords` sets one locally, so no credentials are stored in the repo |
| 15 orders across statuses: now, scheduled, late, cancelled | Done | 18 orders (`OrderDemoSeeder`): pending, accepted, preparing, ready, completed, cancelled and rejected; ASAP and scheduled; one late. Times are relative to when the demo is seeded, so they stay right for a same-day demo |
| Edge cases: closed branch, full slot, unavailable product, used code | Done | Suspended branch "Oborr (i mbyllur)" with pickup off; a slot with capacity 1 that is full; 6 unavailable dishes, shown as sold out; 3 used pickup codes from completed orders. Checked on a freshly rebuilt demo database on 6 December |
| Simulated data labelled as demo; permitted images; no real personal data | Done | "Demo …" restaurant names and a "Demo data" note in every page footer, `.invalid` emails; dishes keep ordinary names; 12 CC0 food photos credited in `backend/database/seeders/assets/demo-photos/CREDITS.md` |

## 10. Test scenarios T01–T18

Done. All 18 are mapped to tests in `docs/testing/acceptance-test-matrix.md`, and every cited test
exists and passed on 6 December (see **Final verification** there). T07 and T10 also
passed in a real browser, and T17 passed a physical restart. T01 covers search, category,
city, open now, sort and pagination (`PublicDiscoveryFilterTest`, `PublicOpenNowTest`).

## 11. Required version and reports

| Requirement | Status | Where |
| --- | --- | --- |
| Manager reports by branch and period: order count, collected revenue, top products, average start-to-ready time, ready after deadline; cancelled/rejected shown separately | Done | `BranchReportsPage`, `docs/api/branch-reports.md` |

Optional extensions, **not built** and not required: online payments, automatic time
prediction, push and email, offers and loyalty, reviews, "I've arrived".

## 12. Delivery

| Requirement | Status | Where |
| --- | --- | --- |
| README: install, architecture, demo accounts, how to start React, Laravel and WebSocket | Done | `README.md` |
| README screenshots | Done | 11 screenshots of the final UI with fictional data in `docs/screenshots/`; three are shown in the README and all 11 in `docs/operations/setup.md` |
| Migrations/seeders; `.env.example` without secrets; ER; API and status docs; test report | Done | `docs/` |
| Production processes (Reverb, queue worker) | Done | `docs/operations/deployment-notes.md`; the README's quick start and `docs/operations/setup.md` give the command |
| Demo video or live demo; 7–10 minute presentation | Partly | `docs/operations/demo-runbook.md` and `docs/project/final-presentation-outline.md`; the three-device demonstration was done on 2 December. The video and slides are made outside the repo |
| Work on branches, merged to `main` by pull request | Done | Every feature was merged through a pull request with a merge commit after CI passed (most recently #31–#38) |

## Still open

Items 1–6 are done. Items 7 and 8 are what remains: one page the specification lists that is covered by another, and the deliverables made outside the repository.

1. ~~Discovery filters: category, city, sort and open now~~ (done in Phase 7, items 1 and 2).
2. ~~Staff management screen for managers~~ (done).
3. ~~Admin: user accounts and platform overview~~ (done).
4. ~~In-page branch switching~~ (done). ~~Restaurant overview page~~ (done).
5. ~~README screenshots~~ (done).
6. ~~Sold-out dishes labelled on the menu instead of hidden~~ (done).
7. A separate restaurant profile page is not built; the menu page's header serves as one (section 6).
8. The demo video and presentation slides are made outside the repo (section 12).
