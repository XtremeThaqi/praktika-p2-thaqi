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
