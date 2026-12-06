# Day 20 — Demo data and final delivery readiness

Branch: `feat/demo-readiness`
Base commit: `1956f62fb6bee6da7f4745e7b11100c78dcd793a` (Day 19 merge, PR #23)

## Preflight

- Repository root confirmed at `C:\Users\ET\Documents\praktika-p2-thaqi`.
- Working tree was clean before branching.
- `git fetch --all --prune` updated `origin/main` to `1956f62`.
- PR #23 was merged and `origin/main` contained the expected commit.
- `origin/feat/responsive-ux` was confirmed as an ancestor of `origin/main`.
- Local `main` was fast-forwarded to `origin/main`.
- `feat/demo-readiness` did not exist locally or remotely.
- `feat/demo-readiness` was created from `1956f62fb6bee6da7f4745e7b11100c78dcd793a`.

No reset, stash, discard or delete was used.

## Baseline audit before Day 20

`DatabaseSeeder` ran only `FoundationDemoSeeder`. The old foundation seeder created:

- Six business categories.
- Three fictional restaurants, all left in `pending` status: Demo Pizzeria Ardhi, Demo Kuzhina Lisi and Demo Furra Drita.
- Four branches: two pizzeria branches and one each for the traditional restaurant and bakery.
- Five fictional `@demo.sofra.invalid` users with random passwords.
- Four staff memberships, all at the pizzeria.
- No opening hours and no approved restaurants, so public menus were not browsable from a clean setup.

`MenuDemoSeeder` was not called by `DatabaseSeeder`. When run manually it created a menu for each of the four existing branches:

- Four menu categories and four stations.
- Twelve products (three per branch).
- Eight option groups (two per branch).
- Twenty-four choices and sixteen product/option assignments.

There was no order demonstration seeder and no seeded administrator. The administrator and demo passwords were already provisioned through the trusted CLI commands.

## Implemented demo data

The new local-only command is:

```powershell
cd backend
php artisan sofra:demo-seed
```

It refuses to run outside `APP_ENV=local`. It runs `FoundationDemoSeeder`, `MenuDemoSeeder` and the new `OrderDemoSeeder` in order, temporarily disables Reverb broadcasting for the fixture run (and restores the configured driver afterwards), and prints record counts plus the main demonstration branch id.

### Foundation

- Six existing business categories, no duplicates.
- Five approved fictional restaurants across five categories:
  - Demo Pizzeria Ardhi (pizzeria, two branches)
  - Demo Kuzhina Lisi (traditional restaurant)
  - Demo Furra Drita (bakery)
  - Demo Laboratori i Shpejtë (fast food)
  - Demo Kafe Panorama (cafe)
- Seven persisted branches, including one intentionally suspended branch (`Demo Kafe Panorama / Oborr (i mbyllur)`).
- Full-day opening hours for every demo branch (49 rows) and pickup settings on the active branches.
- Five fictional accounts and 14 staff memberships across the approved restaurants. The manager, kitchen and pickup roles are represented.
- Demo branches with an unavailable `Europe/Pristina` alias in the local PHP tzdata use `Europe/Belgrade`, which has the same offset and DST rules. The database default remains unchanged for non-demo records.

### Menu

- 36 persisted products across the six active branches.
- 12 option groups and 36 choices.
- Required and optional customization, including zero, positive and negative price modifiers.
- Different prices and preparation times (3–25 minutes).
- Fictional descriptions only; ingredient and allergen claims are not invented.
- Six unavailable/sold-out products, one per active branch.

### Orders

`OrderDemoSeeder` creates 18 persisted orders under stable `sofra-demo-order-01` … `sofra-demo-order-18` idempotency keys. Every fixture uses the real `MenuPrice`, `PickupTokenService` and `OrderWorkflow` transitions. The seeder does not insert an arbitrary status directly.

State coverage:

| Status / mode | Orders |
| --- | --- |
| Pending | 01, 02, 13 |
| Accepted | 03, 16 |
| Preparing | 04, 05 (overdue), 17 |
| Ready | 06, 07, 14, 18 |
| Completed | 08, 09, 15 |
| Cancelled | 10 (customer, scheduled), 11 (manager) |
| Rejected | 12 |
| Immediate pickup (`asap`) | 01, 04–06, 08, 11–14, 16–18 |
| Scheduled pickup | 02, 03, 07, 10 |

Every order has a customer and branch owner, item snapshots, option snapshots, exact totals, payment state, status history, pickup token and (where applicable) preparation events, deadline history, packaging and completion metadata. Completed orders have a paid payment, consumed token, completion actor/timestamp and exactly one completed history row. Ready orders have every item completed and packaging confirmed.

The overdue order (`sofra-demo-order-05`) is first moved through the valid workflow with a future estimate, then its persisted timeline is moved into the past. This is documented in the seeder because the live deadline-change action intentionally rejects a past time; the fixture does not bypass the transition rules. The backdated deadline history is internally coherent: it records a real five-minute extension, the change happens before the new deadline, and the latest entry equals the saved estimate. The preparing order `sofra-demo-order-04` records a visible 15-minute extension in its deadline history.

## Edge-case fixtures

| Edge case | Persisted fixture |
| --- | --- |
| Closed branch | `demo-kafe-panorama` branch `oborr`, status `suspended`, pickup disabled |
| Fully reserved slot | The capacity-1 slot reserved by pending scheduled order `sofra-demo-order-02`; `reserved_count = capacity = 1` |
| Unavailable product | Six sold-out products with active menu categories |
| Consumed code | Completed orders with `pickup_tokens.used_at_utc` populated; `sofra-demo-order-08` is the documented example |

The plaintext code of an already-consumed seeded token is deliberately not written to a document. The live demonstration captures a code before handover and then attempts to reuse it.

## Tests and verification

Backend, from `backend/`:

- `php artisan test --compact` — **203 passed, 3 skipped, 1914 assertions**. The three skips are the MariaDB-only concurrency tests in the SQLite configuration.
- Focused demo suite: `php artisan test --compact --filter=DemoDataSeederTest` — **7 passed, 347 assertions**.
- `php vendor/bin/pint --test` still reports the known pre-existing style failures in unrelated files. Targeted Pint on every new/changed PHP file passes:
  - `FoundationDemoSeeder.php`
  - `MenuDemoSeeder.php`
  - `OrderDemoSeeder.php`
  - `SeedDemoData.php`
  - `DemoDataSeederTest.php`
  - `DatabaseArchitectureTest.php`
  - `MenuArchitectureTest.php`
  - `ProvisioningTest.php`
- PHP syntax checks passed for all new/changed PHP files.

The new tests prove:

- The command succeeds in isolated in-memory SQLite and refuses outside `local`.
- Category, restaurant, branch, product, option-group, user and membership minimums are met.
- At least 15 valid orders exist, with all required statuses and both pickup modes.
- Ready and completed orders satisfy their domain preconditions.
- Edge-case records are persisted and discoverable, and the real public API rejects the closed branch and sold-out product; the full slot reports zero availability and rejects a real subsequent reservation with `slot_full`.
- Scheduled fixtures stay inside the demo branch's opening day, including a run seeded immediately before midnight.
- Two consecutive runs produce identical record counts.
- Non-demo category, restaurant, branch and user records are unchanged.
- No duplicate pickup-token consumption or completion history is created.
- The existing test-database safety guard rejects `praktika_p2`, database URLs and read/write overrides.

The command was exercised against a temporary isolated SQLite file, not against `praktika_p2`. A second run reported the same counts.

Frontend, from `frontend/` (no frontend source changes were needed):

- `npm test` — **35 passed, 0 failed**.
- `npm run lint` — clean.
- `npm run build` — successful; only the existing Vite chunk-size warning.

Repository root:

- `git diff --check` — clean.
- Untracked files were checked for whitespace issues.

MariaDB was not required for the demo-seeder verification: the changes use Eloquent/query-builder operations and the existing transactions, with no new raw SQL or MariaDB-specific assumptions.

## Documentation

- `README.md`: Day 20 status, complete local setup sequence, demo command, fictional records, accounts (emails only), order coverage and pending manual checks. `db:seed` is now documented as the small foundation seeder rather than the full demo.
- `docs/operations/demo-runbook.md`: exact page-14 three-device sequence, routes, roles, expected results, evidence, pass/fail boxes and notes for T07, T10, T17 and the final flow.
- `docs/database/menu-architecture.md`: current menu demo counts and the new demo command.
- This report.

## Pending manual acceptance checks

These were not performed with the running system in this task and must remain pending:

1. **T07** — live kitchen-to-customer update within five seconds on physical devices.
2. **T10** — real browser offline/online recovery.
3. **T17** — stop/restart the physical API and Reverb processes, then refresh the customer order page.
4. **Final three-device demonstration** — the complete runbook with real browser evidence.

## Commands for another operator

```powershell
cd backend
php artisan sofra:demo-seed
php artisan sofra:admin-create
php artisan sofra:demo-passwords
php artisan serve --host=127.0.0.1 --port=8000
php artisan reverb:start --host=127.0.0.1 --port=8080
```

```powershell
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

The administrator and demo passwords are entered interactively and are never printed, logged or stored in tracked files.
