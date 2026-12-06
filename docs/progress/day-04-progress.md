# Day 4 progress — Restaurant and branch management

**Date:** November 13, 2026. **Branch:** `feat/day-04-restaurant-management`. The changes remain for PR review; no merge or ordering feature is included.

## Implemented

- Platform administrator API for real database categories, paginated restaurant search/filter/detail/create/profile updates, and explicit pending approval/rejection, approved suspension, and previously approved reactivation. Reason is required for rejection and suspension. Initial approval actor/time remain intact on reactivation.
- Administrator branch list/create/suspend/reactivate, plus branch-scoped profile reads/writes for active managers and administrators. Managers of one branch gain no restaurant-level or other-branch authority.
- Weekly `opening_hours` model, relationship, additive table, full replacement endpoint, multiple intervals, closed days, explicit overnight flag, week-boundary overlap rejection, and branch-local timezone representation.
- Additive branch columns for pickup enabled, maximum orders per slot, slot interval, and booking window. Existing preparation minutes are configured through the same settings endpoint. There is no slot allocation yet. The reusable `acceptsNewPickupOrders()` gate checks restaurant approval, branch activity, and pickup enabled.
- Audit events for restaurant and branch changes, lifecycle actions, opening hours, and pickup settings. Writes and their audit row share one transaction; rejected/invalid requests leave no misleading event.
- Real React administrator and branch screens, shared management controls, loading/empty/error/success states, confirmation or required reasons for lifecycle actions, and responsive layouts. Customer browsing and ordering remain deferred.

## Database safety

The Day 3 pre-migration test guard was not changed. Both migrations are additive and MariaDB 10.4 compatible. The existing `praktika_p2` database was migrated with `php artisan migrate --force`, never `migrate:fresh`. Counts before and after remained 3 restaurants, 4 branches, 4 memberships, and 0 audit rows; the new opening-hours table had 0 rows. The separate `praktika_p2_test` database was used for automated and browser fixtures.

Migration rollback would remove the new pickup columns and drop `opening_hours`, losing Day 4 configuration and schedules. It was reviewed but intentionally not executed against the development database.

## Verification

| Check | Result |
| --- | --- |
| SQLite Laravel suite | 45 tests, 294 assertions passed |
| Isolated MariaDB suite | 45 tests, 294 assertions passed |
| Laravel Pint | `php vendor/bin/pint --test` passed |
| Frontend lint | Passed without warnings after adjusting effect scheduling |
| TypeScript + production build | `npm run build` passed |
| Desktop browser | Administrator signed in on isolated test database, saw seeded restaurant list, created a new pending restaurant and saw success feedback |
| 390px browser | Restaurant list and branch profile/pickup/opening-hours screen rendered with single-column layout and readable controls |
| Day 4 correction browser verification | On the isolated test database, approved a pending restaurant and suspended it with a reason; API updates and success feedback appeared. A second approval verified focus stayed inside the dialog while saving. Escape, Tab, Shift+Tab, focus restoration, invalid reason feedback, and the 390px restaurant and branch dialogs were checked in a real browser. Rapidly selecting two restaurants left the latest selection visible. |
| Superdesign | CLI was available and authenticated; automatic approval review rejected uploading private source context to its external service. Local design system implemented instead |
| Pull request CI | [Run 18](https://github.com/XtremeThaqi/praktika-p2-thaqi/actions/runs/43478331254) passed all three jobs: SQLite backend, MariaDB 10.4 backend, frontend |

PR [#4](https://github.com/XtremeThaqi/praktika-p2-thaqi/pull/4) remains open and unmerged for review.

The review correction replaced the management pages' native prompts and confirmations with one accessible dialog and added request sequencing so old restaurant or branch responses do not replace the current view. The initial Day 4 browser verification was limited by a native confirmation prompt; the correction removed that limitation. No backend endpoint or authorization rule changed.

## Deferred

Menu CRUD, public restaurant discovery, orders, slot reservations and atomic capacity allocation, kitchen flow, live tracking, QR pickup, payments, and analytics remain scheduled for later days. Day 10 must turn branch-local opening rules into UTC slots, handle nonexistent/repeated daylight-saving wall times as documented in the API contract, and reserve slot capacity atomically.
