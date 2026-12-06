# Final presentation outline

About 8 minutes of talk, then 3–5 minutes of live demo.

## Talk

| Slide | Time | Content |
| --- | --- | --- |
| 1. Sofra | 0:30 | A pickup ordering platform for restaurants. Project 02, Shkolla Digjitale Lipjan. |
| 2. Users and the order | 0:45 | Customer, manager, kitchen, pickup and admin. One order goes pending → accepted → preparing → ready → completed, or ends rejected or cancelled. |
| 3. Architecture | 1:15 | Laravel 12 API, React 19 with TypeScript, MariaDB, Reverb. Session cookies and per-branch roles. One diagram: browser → API → database, with Reverb pushing changes. A live event only tells the page to re-read the order. |
| 4. Data and rules | 1:15 | Restaurants → branches → menus → dishes and options. Orders keep a copy of names and prices. Slots have a capacity. `status_version` stops old updates from winning. The pickup code is stored as a hash and works once; payment comes before handover. |
| 5. Quality | 1:15 | Backend: 324 passed on SQLite (5 skipped, MariaDB-only), 329 on MariaDB. Frontend: 168 unit tests, 133 Playwright checks, lint, build and Pint all pass. Concurrency tests for the last slot, two staff at once and double handover. |
| 6. Live updates | 1:15 | T07: the customer saw "Accepted" 641 ms after the manager clicked. T10: offline and back, one fresh read, no jump backwards. T17: orders survive a restart. The three-device demo was done on 2 December. |
| 7. Design | 0:45 | What we took from Wolt Kosova and what we changed for pickup (screenshots of the menu, tracking and kitchen). |
| 8. Close | 0:30 | Not built: a separate restaurant profile page and the optional extensions. Questions. |

## Live demo

Seed fresh data on the demo database first (`php artisan sofra:demo-seed`, never on `praktika_p2`), then follow the [demo runbook](../operations/demo-runbook.md):

1. Customer orders a dish with options and lands on tracking (Pending).
2. Manager accepts; the customer's page changes without reloading (T07).
3. Customer goes offline and back; the status catches up (T10).
4. Kitchen finishes the items and packaging, then marks the order ready (T14).
5. Pickup checks the code, records payment, hands over; the same code is refused the second time (T13, T18).
6. A customer opens a staff page and is refused.

If time is short, skip the ready-time change and the restart. If a live update doesn't arrive, say so and press Refresh.

## Questions to expect

- **How do you stop a double handover?** The code is used up and the status changes in one transaction; a MariaDB test runs two workers at once.
- **How do you keep branches apart?** Every staff route and channel checks the branch membership.
- **What happens if Reverb is down?** Nothing is lost; the pages fall back to refreshing. See [deployment notes](../operations/deployment-notes.md).
- **What was the hardest bug?** Live updates said "Connected" but never arrived, because of a doubled URL in `realtime.ts`.

## Slides to prepare

- An architecture diagram and a status diagram.
- Screenshots of the kitchen ready gate, the pickup payment gate (codes hidden) and checkout.
- A small results table with the numbers from slide 5.
