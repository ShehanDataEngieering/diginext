# Ticket 14 — vehicle register and details

Complete locally on `feat/ticket-14-vehicle-register`, based on checked integration `f4444946f3c50cc48a0d56d4616ec9d355df88b1`. QA and both review axes used immutable tree `11a61ca6c946bfa236b3e2ad51386f5ed512d80b`. All 160 source, test and build inputs match SHA256 `6fa24b6af0e1e62a72a2346c44f5fe230bee0857e1ffadd6c0bb696668ce2934` before and after execution. Only evidence/progress documentation changed afterward; shipping preflight verifies the staged input map against the completed QA report.

Implementation commit: `b7c97e3617fec603c775efad3594134fd35ec4c0`. Local integration remains on `feat/new-requirements`; no remote push or deployment.

## Behaviour

Vehicles appears immediately above Settings. Staff can register a vehicle with required free-text registration number, vehicle type and owner, open its saved detail, return to the register and select a different vehicle. No country-specific format or duplicate prohibition is imposed. Vehicle identity is separate from Items and Item Units; no driver assignment is introduced.

Renderer calls use the typed preload API. Main checks the trusted-window staff session, forwards only its bearer token and validates service results, including the requested detail ID. The service independently verifies staff identity before executing parameterized vehicle repository operations. Append-only migration 4 creates the separate vehicle register, enables RLS and revokes public/client table and identity-sequence grants. Released migrations 1–3 are unchanged. Existing upgrade-test ledger expectations include version 4.

Failed saves retain entered values and display a cleaned-up error. List/detail failures display retry actions. Saved state is never fabricated after a database error. Future project history, displayed mileage, maintenance bills, insurance and inspection sections explicitly describe their unavailable state; no zero totals or invented assignment dates are shown.

## Red, green and regression evidence

The genuine pre-implementation native RED was the missing Vehicles sidebar button (29.9 seconds). QA then verified the connected slice through actual native Electron/preload/IPC, authenticated HTTP and owned disposable PostgreSQL/Auth. It owned only the three vehicle test files; implementation owned production, documentation, package scripts and the two existing upgrade-test ledger expectations.

All 19 sequential baseline steps exited zero: guarded target and exact-input checks, both application/test typechecks, desktop/service builds, parser/sample/environment/disposable checks, four vehicle HTTP and seven native vehicle cases, PostgreSQL upgrades and native restart, existing service/inventory HTTP, native inventory/inventory-service and authorization regressions. The final input digest remained unchanged. Local execution used Node 26.7.0; no hosted runtime execution is claimed.

Native vehicle cases prove two real form saves, correct selected detail and full Electron restart; a real database-constraint failed save with retained values and same-input retry; actual list/detail read failures and recovery; before-sign-in, after-sign-out, new-session and expired-session behavior; independent service rejection; and honest future sections. HTTP cases cover missing/invalid/forged identity for all three operations, ten realistic free-text records, required-field rejection, selected/missing/invalid identities, failed persistence and read recovery. Rejected requests leave saved state intact and hide private database diagnostics.

## Scoped mutations

The mutation runner replayed all eleven vehicle cases successfully before injecting twenty regressions. All twenty were killed by their intended public-operation assertions. Survived, timed-out, invalid, uncovered and equivalent outcomes were each zero. This is a hand-seeded vehicle scope, not a whole-application score.

Scope: each vehicle IPC session check, session expiry, independent service identity, saved fields and requested identity, unpersisted-save success, required fields/trimming, failed-save/read HTTP status, visible save errors and retained input, list error feedback and list/detail retries. Temporary copies contain exactly the declared input bytes; each result records selection, assertion criterion, original/mutated hashes, exit status and classification. Infrastructure errors and process/test timeouts are classified separately from assertion kills.

Baseline, mutation execution, input maps and per-mutant evidence are preserved in ignored `output/testing`, indexed by `vehicle-qa-11a61ca6-summary.md` and `.json`. Their filenames include the full tested tree and input digest. Implementation independently verified the artifact hashes, all nineteen baseline log hashes and twenty original-source/outcome records. No test was weakened or preflight bypassed.

## Standards

Zero material Standards findings for baseline f4444946f3c50cc48a0d56d4616ec9d355df88b1 to tree 11a61ca6c946bfa236b3e2ad51386f5ed512d80b. The frozen changes follow the documented IPC, protected-session, service-authentication, shared-type and append-only migration rules. No material smell judgement calls warranted reporting. Read-only review completed; no edits, tests, builds or live operations performed.

## Spec

Zero material Spec findings for baseline f4444946 to tree 11a61ca6. The frozen change satisfies Ticket 14's register/detail scope: navigation above Settings, required free-text fields, selected saved-record identity, PostgreSQL persistence, protected IPC, independent service authentication, append-only migration 4 and honest unavailable future sections. Reviewed source and test logic read-only. No tests, builds or live services were run.

Standards: zero material findings. Spec: zero material findings. Neither axis reported a worst issue.

## Commands and visible native demo

Use the [guarded disposable setup](disposable-testing.md). Provider fixtures, native profiles and database schemas belong only to the current run. No private environment file was copied into the immutable QA export.

```bash
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:service:vehicles
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:desktop:vehicles
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:mutation:vehicles
```

A separate actual native Electron Vehicles demo was opened on the active desktop from the same verified source. It created two vehicles through visible forms, reopened the correct detail after a full restart, verified window visibility and its isolated profile, and recorded no uncaught renderer errors or privileged HTTP headers. Its report and screenshot are `output/testing/native-vehicles-smoke.json` and `.png`. The old owned demo was closed only after its recorded PID, profile and runner ancestry were checked. Closing the current demo triggers cleanup of only its own fixtures; QA acceptance fixtures have already cleaned up.

## Limits

This slice does not implement vehicle stays, readings, bills, insurance, inspections, reminders, scanning or the unresolved decision tickets. Ticket 11 remains unanswered and Ticket 15 remains blocked. No production migration, grant audit, hosted deployment, installer distribution, phone/device qualification or real customer email is claimed.
