# Ticket 03 implementation evidence

Branch: `feat/ticket-03-authenticated-ipc`. Baseline: `92b78cec82493b3791f547a8a85bb672efe0ec3e`. Implementation commit: `5148b5214df574d181ab2124b41915423cb58154`; integrated into `feat/new-requirements`.

## Behaviour

Every protected desktop IPC operation checks a session bound to the registered app window, its main frame and its exact document URL. A token or identity supplied in an account-management argument cannot confer authority. The legacy token arguments remain compatible; every verified staff user retains the existing account-management permission.

Verification asks the real Supabase Auth service about the token on each protected operation. A local JWT expiry check can reject but cannot grant authority. Sign-out clears main-process authority before requesting provider logout. Navigation, renderer termination and window destruction also invalidate the binding. Revision checks prevent a delayed verification or protected action from completing with authority invalidated while it was awaiting the provider.

The inventory shell mounts after main-process verification. The unused generic Electron toolkit bridge was removed: it exposed preload `process.env`, including privileged main-process settings, to an anonymous renderer. Only the explicit typed `window.api` remains. No credential values were printed to establish or check this defect.

## Red and green observations

- A real anonymous inventory IPC read succeeded before the guard and now rejects.
- When only the external provider logout request failed, the renderer signed out while the main binding still permitted reads. Explicit main-process clearing made this case pass.
- A real issued token remained usable with the application clock past its expiry. The reject-only expiry check made the native case pass without changing project-wide Auth settings.
- Holding delivery of a successful real Auth response allowed an earlier verification to restore authority after sign-out. Binding revisions made that test pass.
- The anonymous preload probe found privileged environment settings before removal of the generic bridge; the boolean-only probe now rejects that exposure.
- Existing provider behaviour already rejects a disabled account and an explicitly revoked owned session. These cases were confirmed through native IPC and real Auth operations; no additional database session lookup was added.
- Review reproduced a queued write accepted when the token expired during a delayed verification response. Rechecking expiry after reading the response prevents it. The native test then verifies that no write was persisted.
- Review found Settings still calling provider sign-out directly. Its native delayed-logout test failed; routing that button through the shared helper makes protected IPC reject before the provider responds.

## Validation and scoped mutation checks

Use the [guarded disposable setup](disposable-testing.md), then run:

```bash
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:desktop:authorization
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:mutation:authorization
```

The twelve native authorization cases cover all 37 protected preload operations before sign-in and after sign-out, plus expiry, disabled staff, forged tokens, provider revocation, an unregistered Electron window, a different document in the registered window, delayed verification, delayed protected writes, expiry during verification, Settings sign-out and privileged preload exposure. The positive journey uploads and reads an actual Storage photo, assigns it to a unit, exports the project workbook with the photo and reimports it through IPC. The existing native inventory and full-restart journeys remain regression checks.

Only external boundaries are controlled: failed renderer logout, delayed delivery of actual Auth responses, the main-process clock and a cancelled OS file picker. Application handlers, session decisions, repositories and persistence remain real. Unauthorized-operation inputs stay bounded even when a guard mutant admits them. Fixtures use owned schemas/accounts/photos and acknowledged cleanup with recovery manifests.

Rapid native runs exposed a disposable-provider connection limit: closed clients with a different startup search path left separate warm backend pools. A failing four-inventory check reproduced retention using only backend identities captured from its own connections. Test schema selection now uses transaction-local scope, with two connections per fixture/native process; the same isolation/retention check passes. This adds no production pooling option or schema migration. Identical native bundles are reused only with matching full source/public-configuration hashes; profiles, Auth state and database schemas remain separate.

All twelve native authorization cases passed. The mutation runner killed twelve explicit critical-rule regressions: remove operation authorization, accept an untrusted sender, accept a forged token, ignore expiry, ignore expiry during verification, delay Settings invalidation, keep sign-out authority, accept a late verification, permit a late write, expose privileged preload settings, and bypass photo-read or workbook-import authorization. No survivor, timeout, invalid, uncovered or equivalent outcome remains in this scope. The generated report records separate outcome categories and complete tested-input hashes; this is a hand-seeded scope, not a whole-app security score.

The separate disposable-connection mutation restores per-schema startup options and was killed by the ownership-bounded retention assertion. It also has no other outcome categories or exclusions. Authorization outcomes require their selected behavioural failure criterion. An unmodified baseline failure stops the runner, and provider exhaustion/process timeouts cannot count as killed mutants.

Final staged-tree preflight passed on `11e24f093fc66c49f8678a2714817af8bb7c73a8`: type checking, bundle build, 13 parser checks, 2 sample checks, 8 environment checks, 10 target-guard cases, 73 unit-flow checks, 21 import guards, 15 photo/export/Auth checks, 15 account checks, 4 upgrades, fixture recovery, both existing native journeys, the twelve native authorization cases, and every selected mutation scope. Existing sample/environment mutations killed 6/7 respectively; disposable mutations killed 12 with their previously reviewed equivalent exclusion, and migration mutations killed 6. The new connection baseline and its one mutant passed. The four complete-input mutation reports each identify 116 source/test/build/dependency inputs, all matched byte-for-byte against that staged tree; generated reports remain uncommitted.

## Review and limits

Independent standards/spec agents reviewed immutable tree `61a139731c78a47edb494f1dc612f2269bebbfe8` against `92b78ce`. Standards found no documented-rule violation or reportable smell, and identified expiry during verification. Spec identified the Settings sign-out path and no other concrete gap. The parent reproduced both findings with failing native tests, fixed them, and reran both successfully. A focused independent follow-up reviewed `5006d66` through final tested tree `11e24f0` and found no additional standards or spec issue in the connection correction. Final staged-tree shipping preflight passed. A preliminary mutation attempt stopped on an unsuccessful unmodified baseline and supplied no accepted mutation outcomes.

Preflight also stopped on the earlier disposable guard wrapper's 45-second budget after that suite had passed in about 60 seconds. Only that process budget was raised to 180 seconds; guard assertions stayed intact. A later unmodified authorization run exposed PostgreSQL connection exhaustion and stopped before any mutants ran. Capacity recovered through normal pooler idle cleanup; no unidentified session was terminated. The connection-scope correction above addresses the measured cause. The earlier passing staged checks remain evidence for their tested tree; final checks must cover the corrected scope too.

This work does not remove privileged configuration from installers or move desktop database/Storage operations behind a hosted service; tickets 04–09 retain that work. The revocation guarantee depends on the real provider rejecting revoked/disabled sessions, as exercised here, and operations fail closed when verification fails. Expiry was tested with a real token and a controlled application clock, not by waiting for a global project expiry change. Native cross-platform installers, phone scanning, hosted reminders and production rollout remain outside this ticket.

References: [Electron IPC sender validation](https://www.electronjs.org/docs/latest/tutorial/security#17-validate-the-sender-of-all-ipc-messages), [Supabase session termination and JWT lifetime](https://supabase.com/docs/guides/auth/sessions), [Supabase sign-out behaviour](https://supabase.com/docs/guides/auth/signout).

Connection references: [Supavisor pool identity includes search path](https://github.com/supabase/supavisor/blob/main/lib/supavisor.ex), [pool lifecycle](https://github.com/supabase/supavisor/blob/main/lib/supavisor/manager.ex), [PostgreSQL transaction-local configuration](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SET).
