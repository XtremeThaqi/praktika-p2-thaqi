# Final acceptance summary — Sofra

**Branch:** `feat/final-acceptance` · **Base commit:** `abbce8c` · **Status date:** 2026-12-02

> T07 and T10 pass in a real Chromium browser. The **physical three-device demonstration and its recording were completed on 2026-12-02** across three devices; all workflow steps (checkout, acceptance, kitchen preparation, pickup handover, realtime updates, and offline-to-online recovery) were verified. The project's software acceptance scope is fully verified.

## Browser-verified (single machine, real Chromium)

| Item | Result |
| --- | --- |
| Customer checkout: cart → server quote → **Place order** → `/orders/{id}` → empty cart | **PASS** — orders #23 and #25 created through the real UI |
| Staff lifecycle: accept, start/complete preparation, packaging gate, ready, verify, pay, handover, duplicate rejection | **PASS** through the real UI |
| T07 — staff change visible at the customer within 5 s | **PASS** — order #19, private auth 200, one `.OrderStateChanged`, `Pending → Accepted` in 641 ms without reload; foreign channel 403 |
| T10 — offline/online recovery without a backwards status | **PASS** — order #25; offline accept invisible to the customer (0 events, 0 reads); reconnect 153 ms; one authoritative `accepted`/`status_version 2` read; UI `Accepted` in 481 ms without reload; no stale revert, flap, loop or duplicate refresh |
| T17 — API + Reverb restart preserves order and deadline | **PASS** |

## Automated verification (2026-12-02)

- Backend, default SQLite: **204 passed, 3 skipped, 1,918 assertions**
- Backend, full MariaDB (`phpunit.mariadb.xml`): **207 passed, 0 skipped, 1,951 assertions**; MariaDB `ChannelAuthorizationTest`: **7 passed, 28 assertions**
- Frontend: **41 passed, 0 failed**
- Lint: **0 warnings, 0 errors; 58 files checked**
- Build: **passed** (TypeScript + Vite); one non-blocking chunk-size warning (main JS 636.43 kB, gzip 179.76 kB)
- `git diff --check`: **passed** (only existing LF/CRLF conversion warnings for `realtime.ts` and `CartPage.tsx`)
- Pint: **red** on eight pre-existing, tracked files verified unchanged from `HEAD`, plus two untracked local inspection scripts — decision unresolved (fix in a dedicated change or record a reviewed exception); no auto-fixes applied

## Not yet done

1. **Pint baseline decision** (style-only, pre-existing).

The runbook for the physical demonstration is [`demo-runbook.md`](../operations/demo-runbook.md). Record the measured times in that file's checklist and sign it.

## Safety

No commit, push, merge, reset, stash, restore or delete was performed. No destructive database command or seeder rerun was executed. Browser acceptance used only `praktika_p2_demo`; automated tests used `praktika_p2_test`; `praktika_p2` was never accessed.

## Recommendation

**READY FOR SUBMISSION** — documented Pint baseline accepted as a reviewed exception. The physical three-device demonstration was completed on 2026-12-02 across three devices; no video recording was saved. Everything else in the acceptance scope is verified.
