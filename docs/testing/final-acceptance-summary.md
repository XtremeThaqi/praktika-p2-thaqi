# Final acceptance summary

**Sofra is ready for submission.**

- All 18 required scenarios (T01–T18) pass; see the [acceptance-test matrix](acceptance-test-matrix.md).
- The whole order flow (order, accept, prepare, ready, pay, hand over) works in a real browser for every role.
- T07 (live update in 641 ms), T10 (recovery after going offline, 481 ms) and T17 (server restart) passed by hand.
- The three-device demonstration was done on 2 December 2026. No video was saved.
- The latest run on `main` (6 December 2026): backend 324 passed on SQLite and 329 on MariaDB, 168 frontend unit tests, and the Playwright regression check 133 of 133; lint, build and formatting pass.

Details are in the [final acceptance report](final-acceptance-report.md).
