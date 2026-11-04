# Ticket 01 implementation evidence

Branch: `feat/ticket-01-disposable-e2e`. Review baseline: `6bc60b7` (prepared integration branch). Implementation commit: `8127c19d296955e40e07d2be5ab5706158adfe56`. Integration: `feat/new-requirements`; the local ticket records completion. Setup/run/recovery instructions: [disposable-testing.md](disposable-testing.md).

## Delivered behaviour

Explicit disposable selection guards every service-backed integration entry point and test-mode runtime/build configuration. A reviewed project registry, matching database/API identity, verified TLS, complete keys, no production match and no external inventory seed are required before network operations. Test schemas, synthetic input, account/object ownership records, separate Electron profiles and temporary output isolate runs.

The native journey signs in, views Main inventory, creates an assigned Item Unit through UI/preload/IPC/application/PostgreSQL, reloads its persisted unit and dashboard rollup, then attempts a duplicate serial and verifies rejection without success. This is one end-to-end journey with success and failure assertions, not whole-app coverage. Item/Project setup uses real public IPC operations.

## Red and green

- The legacy inventory entry point reached an offline network probe without explicit configuration; after the guard it rejected before any connection.
- Coherent unknown targets, mixed targets and missing consent produced failing guard checks before the corresponding guard slices, then passed.
- Test-mode startup initially accepted an unrecognized target and missing profile isolation; both checks passed after runtime isolation.
- Review exposed a renderer selection split. The regression showed synthetic production settings instead of the explicitly selected public settings; sharing the guarded selection made it pass.
- Native setup initially exposed readiness/selector errors in the test harness. Those are not claimed as product red results. The existing inventory save capability was exercised successfully; deliberate regressions were then detected by mutations.

## Executed validation

- Type checking includes app and tests; bundle builds use separate output from any development app.
- Parser: 13 checks passed. Sample CLI: 2 passed. Environment selection: 8 passed. Disposable guard suite: 10 top-level cases passed, including bounded subprocess scenarios and no-network assertions.
- Existing guarded PostgreSQL inventory flows: 73 passed; synthetic import/reconciliation: 21 passed.
- Guarded Auth management: 15 passed; Storage/export/Auth surfaces: 15 passed. Storage deletion now requires a confirmed missing-object response or acknowledged fixture teardown before discarding recovery ownership.
- Explicit manifest recovery: 1 passed, proving selected schema/account deletion and preservation of another owned schema.
- The signed-in native inventory journey passed on the active desktop; its extended successful/rejected-save journey passed on an isolated Xvfb display. Host restarts were intentional; interrupted runs are not counted as successful validation.

## Mutation evidence

`DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:mutation:disposable` ran real guard entry points and native journeys against isolated source copies. Final generated report: `output/testing/disposable-mutation-report.json`, with per-source SHA-256 identities and command/test selection in the runner. Generated reports remain uncommitted.

Twelve non-equivalent mutations were killed: implicit test-file selection, arbitrary project, absent consent, missing keys, mixed service targets, unverified TLS, external seed, production collision, ignored explicit renderer selection, unguarded test-mode startup, false success after rejected save, and IPC success without persistence. No survivors, invalid runs, uncovered selected mutants or process/test-budget timeouts remained.

One candidate is explicitly equivalent for target safety: falling back to legacy `.env` is still rejected because that same file is checked as production configuration. The standards/spec review considered the exclusion; it is not counted as a killed mutant. Existing sample (six) and routing (seven) mutants retain their separate limited scopes.

## Review and remaining limits

Two independent, read-only review agents examined standards and specification against immutable proposed tree `ca5d900dc83e75aa37ff81493a8afdd4320cf1d0` and baseline `6bc60b7`. Standards found two material defects: renderer file selection and photo recovery ownership. Spec identified the same selection defect, missing operating documentation, and pending final mutation evidence. Both defects were fixed, documented setup/recovery added, and relevant checks rerun. No material scope creep or additional Fowler smells were reported. The parent verified the small fixes; no further review agent was required.

No production access, deployment, customer mail, push or PR publication occurred. This ticket establishes test infrastructure; it does not close the six product/security findings in the imported review. There is no mobile/camera, hosted worker/email or new vehicle-rule coverage yet. Abrupt termination between remote creation and ownership recording remains a recovery limitation; interrupted pre-manifest development runs have no asserted cleanup evidence. Never sweep resources based only on their names.
