# Ticket 19 — checked historical vehicle bill context

Checked coordinator integration includes feature `8336bec78b5da50c4a2b72beeb5040eef346265a` (tree `1f19a5649c365e993598bc76a8d94966393b48ee`) with all **240** accepted technical inputs unchanged at digest `08f06dcc35429569eb245a235c7ff304a25542a24b439e9d1221968667e4cdb9`. The coordinator independently verified all 174 artifact hashes, actual case counts, mutation transformations/assertions, the 30 unchanged backend target/test pairs, both review resolutions and owned lease/cleanup records. Integration has a separate exact-tree shipping preflight. The checked queue is now 21/33; this supplies ordered migrations 1–11 for Ticket 21's final composition. Original preliminary/archive/stash evidence remains retained and distinct; no installer, production or phone acceptance is inferred.

The feature was implemented in the existing `feat/ticket-19-vehicle-bills-in-project-context` worktree. The owner made no root writes, push, PR or production rollout; coordinator integration is recorded above. The retained delivery record supplies the final commit/tree, exact technical map and shipping artifacts. [Preliminary evidence](ticket-19-evidence.md) remains immutable historical evidence rather than final acceptance.

Vehicle detail and project vehicle views show genuine historical stays, Project Days, relevant VAT-inclusive invoices, individual stay totals and a combined project total. Project views load context only for the explicitly selected vehicle, retain access to its full invoice/original history, and reload context after successful project refreshes. Current ownership never substitutes for dated historical stays. Repeat visits remain separate; the effective vehicle-owned invoice counts once in vehicle lifetime/year totals. No insurance allocation, conversion or financial payback was introduced.

Known arrival/departure dates are inclusive context candidates. Thus movement dates can match multiple genuine stays, including zero-day stays with their explicit Event Order. Staff choose a valid matching stay without a preselected first/last/current-project choice or invented time of day. Unknown starts, unmatched dates, ambiguity and unresolved selections remain visible. Bill creation does not require context, including while a context read fails.

Selections record required reasons, complete selected-stay snapshots, verified actors, database Entry Times and expected invoice/movement/context revisions. Identical retries are idempotent; changed request reuse, nonmatching genuine stays, other vehicles’ stays and stale/concurrent selections are refused. A vehicle write lock serializes selections, moves/corrections and invoice edits. An invalidating move, correction/void or invoice-date edit appends an immutable unresolved event in the same transaction. Persistence failure rolls back the triggering operation. Restoring matching dates never silently resolves that selection; explicit audited reselection is required. Original and prior selections remain readable.

## Checked composition and preservation

The original clean branch was aligned to released `e1c46dc49458ad7a0ba9c646885ca346fcec3794` before coding. Before final alignment, all 23 owned source/test/doc paths and their index modes/blob records were archived in `output/testing/ticket19-alignment/owned-before.tar`. Immutable owned stash `2a4a637d83a760e7f4396f9b62cabffa822abad5` was captured by its unique reflog label. This same branch then fast-forwarded only to supplied checked tip `52b4a8bf0035748c924024f4bb03e2033f96c0ca`; that exact stash SHA was reapplied, never a mutable stack index or blind pop. Archive and stash are retained.

All 27 previous artifact hashes were verified before/after restoration and remain unchanged, including the preliminary evidence document. Seven shared-file conflicts retained both18 original-attachment/recovery behavior and19 context behavior. The server, typed IPC surfaces, exact accepted bill request IDs, optional-original retained form/retry behavior and ordered migration ledger preserve both intents. Released migration modules 1–10 remain byte-identical. Migration10 remains SHA256 `8c480244cd42c39ed799d62867f4dea94089d6afc11c3b7ca511aca9b772cb06`; migration 11 follows it. No dummy10, uncommitted18 source copying or final gap qualification occurred.

The checked Ticket 18 base has 228 technical inputs, digest `13a85110d7f616551a8760f1d4d22aa7682d170e6b583d0854a0fd585fabe7c6`. The first combined candidate has 239 inputs, digest `06ea8c6784bbca25ece0489fc2f4088bd99a9d3e16b66f01ea0f1531607b1d12`: 211 unchanged, 17 changed and 11 added. The final240-input digest is `08f06dcc35429569eb245a235c7ff304a25542a24b439e9d1221968667e4cdb9`. Its five-file delta comprises the bounded project-view fix, its two native regressions, the existing native journey’s explicit context-button step, and package/controller registrations and assertion markers. Backend, attachment/recovery and migration implementations did not change during review fixes.

## Qualification and TDD

The single consolidated combined baseline passed 42 application cases:

| Group | Cases |
| --- | ---: |
| Context HTTP, privacy/upgrades and original-byte composition | 7 |
| Context native UI/IPC, failure recovery, auth and restart | 3 |
| Affected Ticket 17 invoice HTTP/native | 11 |
| Checked18 original/recovery HTTP/native | 11 |
| Ordered upgrade/restart | 5 |
| Selected affected Ticket 15 movement HTTP/native | 5 |

Typechecks, private desktop/service bundles and parser/sample/environment checks also passed. The affected Ticket 17 and Ticket 18 assertions were preserved; four upstream files change only actual ledger expectations for11. Original PDF bytes/audit remain identical and reopenable after context choices, movement correction, invoice-date edit and native restart. Checked18’s real lost-response/late-provider-write case passed fresh, including retained unconfirmed intent after aging and confirmed retry. Its protected implementation modules remain exact checked Ticket 18 bytes; historical18 mutation scores are not fresh19 kills or global equivalence claims.

First genuine native RED reached real sign-in, moves and bill saves before failing the missing historical-context capability. Follow-on real HTTP REDs found the absent selection operation and missing invalidation audit event. Their GREEN behavior uses actual UI/IPC, independently authenticated HTTP, disposable persistence and original Storage bytes. A preliminary navigation locator repair and an aggregate-wrapper timeout remain separate diagnostics; neither is acceptance or a kill. The exact two interrupted fixtures were recovered and the logs remain preserved.

Fresh review findings each received a real native RED: eager context panels existed before vehicle choice; and project refresh showed `MATCHED` after another independently authenticated staff account corrected the arrival and the service reported `UNRESOLVED`. Both exact regression tests then passed. Six post-review native passes include those two new cases and four affected baseline cases: 44 distinct application cases overall, not48 distinct cases. A later test-only assertion-order refinement makes the IPC mutant fail on actual forwarded HTTP requests before diagnostic wording; the six selected native cases passed again. Earlier successful review-fix artifacts remain archived under `review-initial/`.

All 32 original critical mutants executed fresh against the combined candidate and had intended assertion kills. After review fixes, 30 backend target/test byte pairs remain identical; the two affected native guards were rerun on final bytes. Two additional review-regression mutants were also killed. This gives 34 distinct critical-rule kills, without double-counting reruns or preliminary kills. No surviving, uncovered, equivalent, infrastructure, executor-timeout or signal outcome is accepted as a kill. Each report retains exact original/transformed hashes, selected case, assertion, log hash and lease/cleanup record.

## Fresh read-only review

### Standards

One P2: eager per-vehicle project context loading reintroduced N+1 requests, contrary to the local Postgres batching guidance. The owner replaced eager mounting with explicit single-vehicle selection. The native regression verifies zero context requests before selection and one request for the selected vehicle. No other material documented-standard violations or smells were reported.

### Spec

One P2: refreshing project vehicles could leave a selected bill panel falsely resolved after an independent correction. The owner propagates successful current parent loads through a refresh generation and ignores stale parent responses. The native regression independently saves another staff member’s correction, refreshes the project, and verifies unresolved status, zero attributed total and retained actor/reason history. No other material Spec findings were reported.

Exactly the two requested native read-only axes ran after the consolidated baseline; no implementation/QA/exploration agents or extra reviews were launched. Both findings were fixed and verified by the owner; no independent post-fix re-review is claimed. Raw review reports and resolution evidence are retained.

## Shipping, cleanup and limits

The installed ship-change preflight is required before the local commit, with explicit safe checks and a separate exact-staged-tree verifier. The verifier checks current qualified bytes, baseline and mutation transformations/assertions/logs, review evidence, prior27 hashes, retained recovery objects, frozen migrations and empty owned manifests. Final preflight/commit/postcommit verification and artifact hashes are bound by `output/testing/ticket19-final/delivery.json`.

Every heavy child leases the shared flock before setup through cleanup; parents remain unlocked, with queue wait separated from execution timeout. Only the approved absolute disposable configuration is used, with uniquely owned schemas/accounts/Storage keys, private temporary builds/profiles/Documents, loopback listeners and Xvfb. Fixture manifests return to empty parity. Root environment deletion, AGENTS/PDF/output/private configuration and recovery references were not modified by this worker. No production data, global exposure or Storage policies were changed.

Qualification is local Linux Electron/Xvfb and real disposable PostgreSQL/Auth/private Storage. Windows/macOS installers, production rollout, phone camera/scanner hardware and future tickets are unqualified. Legacy workbook host-civil-date limitations remain unchanged. Uncertain original uploads remain private recovery intents; age is not evidence of completion. Completed global ticket counts and checked root integration are coordinator-owned.
