# Ticket 26 targeted state-read correction

The coordinator's P2 finding concerns an observed full-fleet request/data dependency, not a measured latency. At preserved checkpoint `0cd6e0b65d386dc6c7dbde1753874ad5b7404ad7`, every known camera scan and kit refresh fetched `/v1/valuable-units` and selected one row locally. The original 299-input readiness and all 171 artifacts remain unchanged, including readiness SHA256 `fc31b945495dbf690cc411efbeb43763058885ff3fb2f74ebd9996f26721d558`.

One genuine browser RED used real Auth, two persisted units, camera pixels/jsQR, a rendered ordinary unit, a rendered valuable unit and a completed checklist refresh from version 1 to 2. The observer then found three actual full-fleet GETs where none was permitted. Its original RED, source map and successful cleanup lease remain under `output/testing/ticket26-targeted-read/red/`. The identical case passed after the fix, observing exactly the ordinary target, valuable target and valuable refresh GETs, without a fleet request.

The service now exposes authenticated `GET /v1/valuable-units/:id` using its existing `getValuableUnit(db,id,now)` and existing `ValuableUnit` response. Its existing id-filtered single-snapshot query is unchanged. The fleet list remains for the desktop fleet view. The camera uses the targeted response as its second read, preserving both immutable id and exact decoded Serial/ID checks; its included history replaces the redundant separate history request. Kit refresh reads the same targeted endpoint and checks both id and serial before accepting current state. Missing, refused or failed target reads do not fall back to the fleet.

No schema, shared DTO, desktop IPC, migration, reviewer policy, movement operation, receipt, original-photo ownership or hold rule changes. Existing rename-mutation anchors follow the retained identity check's new `state.history` expression; their assertions are unchanged. No new latency claim or client decision is introduced.

The focused HTTP case uses two real units and actual outgoing/physical-return operations. It compares the targeted state with the fleet projection, verifies current revision/history/checklist, immutable original checks, a persistent hold and original bytes, verifies ordinary-unit isolation, rejects anonymous/forged reads and missing/wrong targets, and confirms reads leave public state unchanged. A separate browser case forwards then aborts a real successful target response, verifies honest read failure without fleet fallback, performs a real serial rename, refuses stale refresh identity and recovers by scanning the actual new label.

Qualification is limited to affected public paths: the three new cases plus eight valuable, seven checked-28 and eight ordinary/Auth/identity cases. Types and temporary desktop/service/website bundles are fresh. Nine targeted mutations test fleet fallbacks, target isolation/authentication, missing-target fallback, retained facts, second-read scan/refresh identity and current checklist refresh. Each requires its named public assertion for the exact transform; setup, signals, process timeouts and actionability failures cannot count as kills. Commands:

```bash
export DIGINEXT_TEST_CONFIG=/home/shehanp12/Projects/test/diginext/.env.test.local
export DIGINEXT_TARGETED_READ_REPORT_DIRECTORY=/absolute/new/owned/report-directory
node --import tsx test/mutation/phoneTargetedRead.ts
DIGINEXT_TARGETED_READ_PHASE=mutate node --import tsx test/mutation/phoneTargetedRead.ts
```

The static parent freezes source/test/build/dependency inputs and leases each heavy child separately, before fixtures through exact cleanup. No outer/nested lock or timed queue wait is used. Native checks use owned Xvfb; only approved disposable configuration/accounts/schema/objects/TLS/listeners/profiles/builds are used. Earlier counts and mutation scores are preserved as historical scopes, not relabelled as fresh qualification of this correction. Unchanged offline parser/sample/environment evidence retains its exact relevant source/dependency property only.

This is an owner-verified correction to the coordinator finding, without extra agents or independent re-review. The original two native axes and dispositions remain separate. Linux controlled-camera software evidence establishes no actual phone/browser/minimum-version/access/HTTPS-camera/hosting acceptance. Tickets25/26/28 remain incomplete, all original final25/33 gates remain unwaived and count22/33 is unchanged. Root has not integrated Ticket26; subsequent checked root composition remains coordinator-owned.

## Accepted owner qualification

All **26 fresh affected cases** pass, along with full typechecking and temporary desktop/service/website bundles. All **9 fresh targeted-read mutants** reach their intended public assertions; zero survivors, timeouts, invalid/uncovered cases or equivalent exclusions are accepted. Every accepted child restores empty owned fixture manifests. The frozen candidate contains **302 technical inputs**, SHA256 `0622f8b5022cff47937b50e075146557eeeae4c924a3f217e0fdfe075809efc3`. Separate source/log/lease/preflight and committed/index/working proof is recorded in `output/testing/ticket26-targeted-read/readiness.json`. The original171 artifacts/readiness are checked again without modification before shipping.
