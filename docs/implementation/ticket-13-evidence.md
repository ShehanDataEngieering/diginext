# Ticket 13: historical handover evidence

Implemented in the dedicated worktree `/home/shehanp12/.t3/worktrees/diginext/feat-ticket-13-historic-0715627a3e298bc4`, branch `feat/ticket-13-historical-handover-evidence`. The initial clean binding was `8e2fd930be6b0dd7c96d1768fc201fa14f16a211`, tree `281ab86c5d823f331748e05e1cd7cc9e84b17a5a`. This same branch fast-forwarded to checked Ticket 12 feature `cb348db24b5de22f5c1911a03ae34d2751e02160`, tree `be47b89b47150cdf2f3c8479013cdc60c6405e99`, then to checked root integration/currency documentation tip `b4a655057a222a64d929680ec63894d496a32518`. Coordinator integration remains separate.

Implementation commit: `7667d4ef6eb7e169d07e7c6274fc63f0f9bf492b`, tree `07836f8109f8f03861ae187eb3a33f4a85d2a0ca`. Its exact staged shipping preflight passed. Closing status documentation changes no technical inputs; final branch/commit/tree and complete artifact hashes are pinned in delivery metadata.

## Behavior and ownership

The trusted completion operation captures original unit identity, catalogue/project labels, audit dates, remarks, gallery order and cover before applying closeout edits. It separately records the entered serial/date/remarks, handover header, actions, condition, destination, signature and toolbox evidence. The checklist slot is explicitly empty; valuable-kit designation, checklist policy, corrections, reviewers and holds remain outside this ticket.

Original private bytes use immutable existing object keys with durable snapshot ownership. Before write locks, the service checks known deletion reservations in a short transaction, releases those locks, then verifies candidate bytes with four workers and one ten-second batch deadline. The actual completion transaction locks selected units and photo-log rows, captures the originals, locks required references in deterministic order, and rechecks both the verified set and deletion reservations. Snapshot, photo pins, movements, current unit changes, project completion and operation receipt commit together. No provider call occurs while completion holds database locks.

Cleanup that reserved an object first prevents completion from claiming it, including ambiguous/failed removal retries. Completion that pins first makes cleanup refuse deletion. Gallery/unit/photo-log cleanup therefore cannot remove completed originals. There is no new copy requiring cross-provider commit compensation. This covers service-managed cleanup, not an operator deleting objects directly outside the application.

Migration 8 appends after unchanged released migrations 1–7. Both new tables explicitly enable RLS, revoke PUBLIC/anon/authenticated privileges and install restrictive deny policies. Their natural keys create no sequences. An index supports reference lookup. Database triggers reject updates/deletion of completed payloads and their pins. Current Ticket 12 history, revisions, responsible persons, verified actors and receipt semantics remain intact; desktop distribution stays public-only.

Public history and Excel export use recorded snapshots rather than today's source-project membership. Serialized and removed quantity-only identities remain in historical evidence without inventing visible IDs. Later unit, gallery, catalogue, project and photo-log changes cannot replace those facts. Reopened workbooks preserve original metadata, separate entered facts, ordered gallery media, toolbox evidence and signatures. Missing captured media fails export rather than silently producing a complete-looking report.

Legacy records receive no lazy/backdated snapshot. Existing handover facts remain recorded; available current identity/metadata/photos are labelled recovered data. Original evidence and capture time remain unavailable. Both native history and workbook/provenance sheets disclose that boundary.

## Real RED and GREEN

The native RED signed in, imported an independently written workbook through Projects Browse, completed return/transfer/retirement through the handover form, saved the actual fixed-Documents XLSX and reopened it. The transferred unit's original audit-date cell was empty instead of `2026-11-04`. The same audit/remarks/original-byte assertions pass with snapshots. `red-input.json`, `red-behavior.log`, `green-vertical.log` and `tdd-assertion-proof.json` retain that cycle and unchanged acceptance assertions; later coverage extends the test rather than claiming the whole final file is identical.

The additional native journey completes serialized and quantity-only units, changes catalogue/project/unit facts, removes galleries and toolbox entries, cleans up units, restarts Electron, reopens history and downloads the actual report through its UI. It verifies original public bytes, gallery order/cover, inspection facts, separate entered facts and workbook media. Retirement coverage explicitly checks original audit/remarks, separate entered retirement remarks and the retired row's actual original photo bytes.

HTTP checks exercise real independently authenticated service operations, disposable PostgreSQL/Auth/private Storage and actual workbook decoding. Owned database fault markers prove failures occur after snapshot/pin/movement/project work, including receipt insertion. Full public state proves rollback and exact-request retry/replay. Provider failures, known cleanup conflicts, actual contending pin locks, concurrent gallery replacement and unrelated movement during paused byte validation are covered. No application/repository/HTTP-result/file-write operation is stubbed.

## Qualification

The final frozen technical identity is **`37805b9df2d6c1bfc278becc7dc782aeb93d79ec733d1954aad52997edfc2f5f`**, covering 207 source/test/build/dependency inputs. Artifacts are retained under ignored `output/testing/ticket13/qualification-final-v3/` in this worktree.

| Fresh baseline group | Passed cases |
| --- | ---: |
| Historical evidence HTTP | 11 |
| Native cleanup/restart/history/export | 1 |
| Workbook HTTP/native regressions | 6 / 7 |
| Photo HTTP/native regressions | 9 / 15 |
| Equipment movement/history/receipt HTTP | 27 |
| Upgrade and native restart | 5 |
| Public-only startup/access/configuration and actual Linux package | 7 |
| Total | 88 |

All **17 fresh scoped critical mutants** were killed by their intended assertions: zero survivors, process/test timeouts, invalid or uncovered runs, and no equivalent exclusions. They cover source lookup, current-data replacement, legacy fabrication, object deletion, original metadata/gallery order, snapshot immutability, completion/receipt rollback and replay, authorization, new-table ACL/RLS, cleanup reservations, reference-set revalidation and provider calls under assignment locks. This is scoped rule verification, not a whole-application mutation score. Each heavy child independently acquires the shared lease before setup and holds it through cleanup. Queue time is separate from its execution timeout. Reports pin full input maps, unique anchors, transformed-source hashes, selected assertions, log hashes and per-child lease/fixture-cleanup evidence.

The actual Linux package qualifies `app.isPackaged`, public-only resources/configuration, sign-in, inventory/history, original private photo bytes, reopened workbook output and Settings account access. The accepted ASAR and package/extracted-resource hash manifest are retained. Exact staged shipping preflights and final commit/tree/artifact hashes are recorded in [delivery metadata](../../output/testing/ticket13/delivery.json) and its artifact inventory.

## Two review axes and bounded fixes

Exactly two fresh native Matt read-only axes reviewed staged tree `7a1576498a02c5ab971ce69858d4c730bb25de0b` against checked base `b4a655057a222a64d929680ec63894d496a32518` after the nine-case evidence baseline was green. Standards found one material issue: Storage reads held the global equipment-write lock. Spec found one verification gap: retired original metadata/media was not asserted. The owner resolved both with real regressions; no extra agents or review rounds ran. Original findings and dispositions remain in `reviews-original.json` and `reviews-disposition.json`.

The lock regression genuinely failed while a paused original-byte read blocked an unrelated assignment; it passed after validation moved before the transaction. Completion still checks the actual locked reference set and reservations. The native retirement assertions now pass in the reopened workbook. The existing five-second native success wait was below the measured five-unit completion duration: actual HTTP 201 at 5,594 ms. The suite-standard 30-second wait now also asserts real HTTP 201 within the actual desktop 15-second deadline, retaining failure visibility.

Preliminary attempts remain separate: missing native/dependency setup; schema-role positive-control correction; freeze stops after bounded review/type/formatting changes; the short native wait; and the changed refusal reason for already-retired signatures. The unchanged refusal assertion and the slow-Storage movement regression passed together after the short pre-read reservation check. No preliminary failure is counted as a mutation kill. Final acceptance uses only the frozen baseline and scoped mutation report above.

## Limits

The legacy Ticket 07 host-local worksheet-date bug remains separate; workbook regressions use Europe/Stockholm. Ticket 12/15 movement/calendar behavior remains independent. Workbook media proof uses original PNGs and retains the existing format mapping; this ticket does not add image-format conversion. Native/packaged Linux checks do not qualify Windows/macOS installers or production configuration, grants or deployment. Blocked decisions, including partial/open Ticket 16 after only the confirmed SEK answer, remain unchanged. No root/master integration, push, PR, deployment or customer mail is part of this delivery.

## Checked root integration

The coordinator integrated checked feature `763d6375c8ad3d696b5672e9c65a944efa190dfc` (tree `294f6fe66e5fcf32a79a66418d4e93af87cd779d`) into `feat/new-requirements` from checked base `b4a655057a222a64d929680ec63894d496a32518`. All207 technical inputs remain the accepted `37805b9df2d6c1bfc278becc7dc782aeb93d79ec733d1954aad52997edfc2f5f`; only three closing status/evidence documents differ. The separate ship-change integration preflight verifies239 artifact hashes,88 actual passing cases,17 intended mutant transformations/logs/leases, both bounded review fixes, accepted Linux resources and append-only migration8 with protected local artifacts. The reviewed read-only audit prefix is reused without invoking its artifact writers; no live acceptance or independent post-fix review is repeated. Integration and preservation/preflight records are retained under ignored `output/testing/coordination/ticket13-integration/`. Windows/macOS, production and the legacy workbook date limitation remain unqualified as above.
