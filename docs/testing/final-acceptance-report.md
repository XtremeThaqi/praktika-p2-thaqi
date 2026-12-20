# Final acceptance report

How Sofra was tested end to end, beyond the automated tests in the [acceptance-test matrix](acceptance-test-matrix.md).

## Result

Everything passes. The automated suites are green, the full order flow works in a real browser, and the three-device demonstration was done on 2 December 2026 (no video was saved).

## The full flow in a browser

Tested with the demo database (`praktika_p2_demo`), each role signed in through the real login form in its own browser window:

| Step | Result |
| --- | --- |
| Customer builds a cart, gets the server price and places the order | Passed |
| Manager accepts it with a ready time | Passed; the customer saw it live |
| Kitchen starts preparing | Passed |
| Manager moves the ready time by 10 minutes, with a reason | Passed; the customer saw the new time and its history |
| Kitchen completes the items, confirms packaging and marks the order ready | Passed; "ready" stays disabled until items and packaging are done |
| Pickup checks the code | Passed; it doesn't complete the order |
| Handover before payment | Refused, as it should be (T18) |
| Payment recorded, then handover | Passed; the order is completed and the code is used up |
| The same code again | Refused: "This pickup code has already been used." |
| Customer opens the pickup or manager screen | Refused |

On 6 December all six demo steps from section 12 of the PDF were run again with real sign-ins, after the last fixes, and passed.

## Re-check on 20 December 2026 (after the deadline)

Two gaps found when comparing Sofra with the spec again were fixed after the 6 December deadline: the kitchen can now change the ready time, and the suggested ready time comes from the longest dish in the order. See [requirements-status.md](../project/requirements-status.md).

| Suite | Result on 20 December |
| --- | --- |
| Backend, SQLite (`php artisan test`) | 366 passed, 6 skipped (the MariaDB-only tests) |
| Backend, MariaDB | Not re-run: MariaDB wasn't running on this machine. Last run 6 December, 329 passed |
| Frontend unit tests (`npm test`) | 227 passed |
| Playwright regression, mocked API (`node tests/customer-regression.mjs`) | 133 of 133. Two menu-header checks still expected the text from before 18 December ("1 dish · 1 sold out"); they now expect "1 available · 1 sold out" |
| Type check, lint, Pint | Pass |

In a browser, signed in as the demo kitchen account (local API on a throwaway SQLite copy of the demo data, without Reverb):

| Step | Result |
| --- | --- |
| Every accepted or preparing ticket has "Change ready time" | Passed (orders #3, #4, #5) |
| The dialog suggests now plus the longest dish | Passed: order #5 has 10- and 15-minute dishes and the dialog started 15 minutes ahead, not 25 and not the branch's 20 |
| A 4-character reason | Refused in the dialog |
| A valid time and reason | Saved through `PATCH /api/kitchen/…/estimated-ready-at`; the ticket shows the new time and the history row names Demo Kitchen, the previous time and the reason |
| The manager opens the same order | Sees the same history row |
| The manager calls the kitchen route | `404` |

## The three manual checks

| Check | Result |
| --- | --- |
| **T07**, a staff change reaches the customer within 5 seconds | The customer saw "Accepted" **641 ms** after the manager clicked, without reloading. Another customer's order channel returned 403. |
| **T10**, internet drops and comes back | The manager accepted the order while the customer was offline. After reconnecting, one fresh read showed "Accepted" in **481 ms**. The status never went backwards and there was no reload loop. |
| **T17**, server restart | The API and Reverb were stopped and started again. The order, its ready time and its 5 history rows were all still there, before and after a refresh. |

## Problems found and fixed on the way

- **No checkout button.** In the first rehearsal the cart stopped at the price check. The checkout was added and then tested in the browser.
- **Live updates didn't arrive.** The private-channel login used a doubled URL (`http://127.0.0.1:8000http://127.0.0.1:8000/api/broadcasting/auth`), so the browser never subscribed even though it showed "Connected". It now uses a relative path, and `frontend/tests/realtime-auth.test.mjs` guards it.
- **Reconnecting** now triggers exactly one fresh read of the order (covered by `frontend/tests/realtime-state.test.mjs`).
- **Code formatting.** `pint --test` used to fail on eight old files; they were fixed in #40.

## Safety

Browser tests used only `praktika_p2_demo`, and automated tests only `praktika_p2_test`. The main `praktika_p2` database was never touched. Demo passwords were never printed or committed.
