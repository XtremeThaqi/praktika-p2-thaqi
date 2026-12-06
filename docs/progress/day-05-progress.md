# Day 5 progress — Menu architecture

Date: November 14, 2026. Branch: `feat/day-05-menu-architecture`.

Reviewed merged Days 1–4, progress reports, schema/ER/auth/design documentation, models, policies, factories, migrations and tests, and all 15 pages of the local specification. Main was fast-forwarded to `f16a75d` before branching.

Implemented six additive menu migrations, six models/factories (including a custom assignment pivot), sorted relationships on Branch and menu models, composite foreign keys for branch ownership, range constraints, model-save validation, persisted-price customization validation, and a management authorization helper using the existing branch policy. Added a dedicated transactional, repeatable fictional menu seeder. Full design and Day 6 requirements are in [menu-architecture.md](../database/menu-architecture.md).

## Executed verification

- SQLite: **90 tests, 392 assertions passed**.
- Isolated `praktika_p2_test`, MariaDB 10.4.32: **90 tests, 392 assertions passed**. Tests include raw FK/unique/CHECK/deletion failures, model number validation, pricing, authorization and repeatable seeding.
- `php vendor/bin/pint --test`: passed.
- Frontend `npm run lint`: passed without warnings; `npm run build`: TypeScript and Vite production build passed.
- All six migrations ran as batch 5 on existing `praktika_p2`; `migrate:status` reports all 17 migrations ran. No reset, fresh migration or wipe was used.
- Full-row SHA-256 comparisons before migrations and after two menu seeds matched for restaurants (3), branches (4), memberships (4), audit logs (0), users (5) and opening hours (0). All six new tables use InnoDB.
- Two development menu-seeder runs produced 4 categories, 4 stations, 12 products, 8 groups, 24 choices and 16 assignments. Automated repeatability tests also preserve a changed product price and existing menu namespaces.
- Existing authentication and management API regression tests pass. Frontend source is unchanged; browser interactions were not rerun for this database-only change.
- PDF remains local and ignored. Database credentials, local verification hashes, build output and helper scripts are excluded from commits. The Day 3 test guard is unchanged.

A Windows console encoding error while reading the PDF was resolved by explicitly using UTF-8. No package or dependency changes were needed. Superdesign was not needed for this database task and no private design context was uploaded.

## Scope and handoff

Day 6 can implement branch-authorized CRUD using model validation, composite FK guarantees and MenuAccess. It must add dedicated request validation, transactional writes/audits, inactive-station assignment checks and manager UI. The pricing helper is not a concurrent checkout reservation: later order creation must revalidate under its transaction and persist historical snapshots. The final 30-product/five-business-type demo dataset is still a later deliverable.

No menu API/editor, discovery, cart, order, slot allocation, kitchen workflow, payment, QR, WebSocket or analytics feature was added. The PR is to remain open for review.
