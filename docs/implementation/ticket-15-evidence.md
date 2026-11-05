# Ticket 15 — vehicle stays and displayed mileage

Implementation lane: `feat/ticket-15-vehicle-project-stays`, approved base `b2d5abc0e5178f532a32cc6da1d4d393ffa3c9f3`. Worktree: `/home/shehanp12/.t3/worktrees/diginext/feat-ticket-15-vehicle-project-stays`. No root runtime changes are inputs to this lane.

## Pinned contract

Use native Electron UI/typed IPC and independent authenticated HTTP with real application operations and owned disposable PostgreSQL/Auth. External clock and persistence/network faults may be controlled. Renderer accesses only `window.api`; the service verifies the entry actor and owns the transaction.

Vehicles move between Projects/Available. Record actual dates, explicit same-day Event Order, exact displayed decimal km, Assigned By (account or name) and a separate trusted Entry Time/actor. Calendar differences use Stockholm today for ongoing stays; Monday→Tuesday = 1 and same-day = 0. Repeated visits remain separate. Unknown legacy starts have unknown days and incomplete known-stay totals. Lower readings require a reason. Conflicting backdates require a separately saved audited correction, preserving originals. Requests use idempotency IDs and revision/source checks under a vehicle row lock.

## TDD evidence

First RED: `output/testing/ticket15/first-red.log`; real sign-in, project and vehicle fixtures and selected detail succeeded, then the native assertion `vehicle detail must offer a real project assignment` failed on missing Ticket15 functionality. No service/application action was mocked.

First implementation rerun reached saved assignment/history, then failed on an existing Projects count-badge locator. This was a harness issue, corrected to the existing accessible name; it is not counted as feature RED or GREEN.

## Integration touchpoints

Shared IPC contracts, main dataHandlers, preload/declarations, service server/operation identity, Vehicles and Projects views, package scripts and migration-ledger expectations need coordinated merging with Ticket07. Migration5 is reserved for this lane. Migrations1–4 and the frozen legacy schema are preserved. No root edits, merges, pushes, PRs, deployment or parked-app interactions are authorized or performed.

The first native assignment journey passed after that locator repair (`slice1-green.log`): actual form, current project, stay/readings/person, Projects view and full Electron restart. Further genuine RED→GREEN pairs cover missing correction operation (404→200), legacy unknown start (400→saved unknown), account Assigned By (400→verified snapshot), native correction controls (missing→working), and saved account replay after deletion (400→idempotent success). `clock-red.log` captures the initially unavailable external clock control, rather than claiming a wrong production date; the injected clock then proves Stockholm midnight, refresh and spring DST with independent literals under Pacific/Honolulu process timezone.

Prefinal baselines: six real HTTP cases and three native cases passed. Follow-up strengthened tests fail persistence *after* event/audit insertion to prove transaction rollback, add widened concurrent inserts, and check migration5 RLS and client-role table/sequence grants. Final baseline and mutations below supersede these interim results.

## Reproduction

Set `DIGINEXT_TEST_CONFIG` to the approved absolute private test file, `DIGINEXT_TEST_FIXTURE_DIRECTORY` to this lane's own ignored manifest directory, and prepend the cached native tools to PATH. Every heavy command obtains the shared `live-heavy.lock` before setup, through test cleanup. Example test commands are `npm run test:service:vehicle-stays` and `xvfb-run -a npm run test:desktop:vehicle-stays` inside that flock. Run the mutation coordinator *without* an outer flock, setting `DIGINEXT_TEST_HEAVY_LOCK` to the same absolute lease; it locks each selected test child and releases between mutants.

Final artifacts live under this worktree's ignored `output/testing/ticket15/`. No private configuration is copied into source or evidence. Temporary native bundles, profiles, Documents, service listeners and schemas are separately owned and cleaned by the existing guarded harness. The parked inspection app is untouched.
