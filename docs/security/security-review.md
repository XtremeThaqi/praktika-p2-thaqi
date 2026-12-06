# Security review

Each security requirement from page 10 of the project PDF, and where it's handled. This was a review of the code and tests, not a penetration test.

| Requirement | How Sofra does it | Tests |
| --- | --- | --- |
| Limit login attempts | 5 a minute per email and IP | `AuthenticationTest` |
| Limit registrations | 10 an hour per IP | `AuthenticationTest` |
| Limit order creation | 10 a minute per user and IP | `SecurityHardeningTest` |
| Limit pickup-code guesses | 20 a minute per user and IP, on both verify and handover | `SecurityHardeningTest` |
| Staff see only the customer data they need | Staff see the customer's name, not their email | `ChannelAuthorizationTest`, `SecurityHardeningTest` |
| No plain-text passwords | Laravel's `hashed` cast; the hash is never returned | `ProvisioningTest` |
| Strict input | Extra fields are rejected; passwords need 12+ characters | `AuthenticationTest` |
| CSRF and sessions | Sanctum CSRF on every write; the session is renewed on login and destroyed on logout | `AuthenticationTest` |
| Branch and role checks | Policies read active memberships from the database; a foreign branch returns 404 | `BranchAuthorizationTest`, `SecurityHardeningTest` |
| Private live channels | An order channel is only for its customer; branch and station channels need the matching active role | `ChannelAuthorizationTest` |
| Safe image uploads | Only JPEG, PNG and WebP, up to 5 MB and 6000×6000 px, checked again on the server | `MenuManagementTest`, `SecurityHardeningTest` |
| No duplicate orders | A required `Idempotency-Key`; a retry returns the same order | `OrderPlacementTest` |
| No outdated updates | Status changes check the current status and return 409 if it has changed | order tests |
| Slot capacity is safe | The slot is locked and counted in the same transaction as the order | `MariaDbOrderConcurrencyTest` |
| Handover only once | Order, code and payment are locked; the code is used once | `PickupHandoverTest` |
| Events only after saving | Broadcasts are sent after the commit, and a failed broadcast doesn't undo anything | `PickupHandoverTest` |
| History with who and when | Status history and the audit log store the person and the time | order and audit tests |
| Deactivate, don't delete | Status flags; foreign keys block deletes | migrations |

## Gaps that were found and fixed

1. **Placing orders had no rate limit.** A signed-in user could send unlimited orders. Now there's a limit of 10 a minute per user and IP.
2. **Handover could be used to guess pickup codes.** Only `verify` was limited. Handover now shares the same 20-a-minute limit, and a blocked attempt doesn't use up the code.

`backend/tests/Feature/SecurityHardeningTest.php` covers both fixes, plus wrong roles, foreign branches, inactive staff, hidden customer emails, bad uploads and attempts to send prices.

## Known limits

- Rate limits use Laravel's cache, so production with several servers needs a shared cache (Redis or database).
- Limits are per account and IP, so someone with many accounts gets a budget for each.
- The app shows a general error for `429`, not a countdown.
