# Ticket 15 — vehicle stays and displayed mileage

Complete locally and checked into `feat/new-requirements`, including checked Ticket07 alignment. No production rollout or public publication is claimed.

Branch: `feat/ticket-15-vehicle-project-stays`. Approved base: `b2d5abc0e5178f532a32cc6da1d4d393ffa3c9f3`. Implementation and all fixtures belong to `/home/shehanp12/.t3/worktrees/diginext/feat-ticket-15-vehicle-project-stays`.

## Delivered behaviour

Vehicles supports assignment, transfer and return to Projects/Available with actual Event Dates, explicit same-day Event Order, exact displayed decimal kilometres and Assigned By. An existing staff account is verified and snapshotted by the service; an entered person's name is also accepted. Both remain separate from the verified entry actor and database Entry Time. No account creation, impersonation, driver assignment or distance/rollover arithmetic is introduced.

Vehicle and project views show current assignment, separate stays/readings and per-project totals. Calendar differences are Monday→Tuesday = 1 and same-day = 0. Ongoing stays use the current civil date in Europe/Stockholm globally. Legacy starts can remain unknown; individual duration is unknown and known-day totals are labelled incomplete. Repeated visits stay separate.

The service owns complete atomic operations under a per-vehicle lock. Stable request IDs reject payload reuse and duplicate completion; revision/source checks protect stale and concurrent moves. Lower readings require a reason. Conflicting backdates remain refused until a separately saved audited correction resolves the history. Corrections and explicit voids append audit records, preserve originals and validate the remaining source/date/order chain. Project archive never fabricates a vehicle return.

Renderer data operations use typed `window.api`, protected main IPC and independently authenticated HTTP. Migration5 adds private movement/correction tables, RLS and revoked PUBLIC/anon/authenticated table/sequence privileges. Released migrations1–4 and the frozen legacy schema remain unchanged.

## TDD evidence

First native RED: successful real sign-in, public project/vehicle fixture creation and saved detail, then `vehicle detail must offer a real project assignment` failed on missing Ticket15 behaviour. First GREEN used the actual assignment form, both vehicle/project views and full Electron restart. The first implementation rerun encountered the existing Projects count-badge locator; correcting that locator was a harness repair, not another product RED.

Follow-on genuine RED→GREEN pairs cover correction (404→saved audit), unknown legacy starts, account Assigned By, correction controls, and replay after responsible-account deletion. The controlled-clock RED records the initially unavailable external time seam, not an incorrect production date. Its GREEN proves Stockholm midnight/refresh/DST under Pacific/Honolulu process timezone.

Read-only review findings also got real RED→GREEN regressions: an unrelated vehicle row lock blocked project reads before batching; a delayed real HTTP history response overwrote a confirmed native form save before response invalidation. Application actions were never stubbed.

## Checked checkpoints and reviews

Implementation commit `c764e49d226e2b0a74809adae4270669fef51658`, tree `b578cef3cba344dab8b152a5ac54e5680ca52958`, passed17 baseline steps and29 intended mutation kills on inputs `a1dfc198b285692b79850406fc0f3fdfbcaec214809bcbb761befe0f330b4f71`.

### Standards

Fresh read-only review of c764e49 against the fixed approved base found one P2: fleet-wide FOR SHARE locks and per-vehicle N+1 reads. Fixed locally in `302df322f220ae511c71a0213f6845bbd465a00e` with one relevant-project SQL snapshot query and shared history assembly, without movement locks. The public lock-isolation test passes and also checks destinations introduced/removed by audited corrections. No other material Standards findings.

### Spec

Fresh read-only review of the same commit found one P2: a delayed refresh could replace confirmed current project/readings. Fixed in302df32 with load/save generation checks. The native delayed-real-response test passes, and removing the guard is killed by that intended assertion. No other material Spec findings or scope creep. No independent post-fix re-review is claimed; the parent fixed and verified both bounded findings without additional agents.

The checked review-fix tree is `7c8e4a28d33a7baaec6ceab707cd068b34a759d7`. All17 baseline steps and31 intended mutation kills passed on inputs `d27f236219f4d386b7e975e0c29cfe476a43f13111eb6ce37cbb29b89ba2b794` (Node26.7.0). Survivors, invalid runs, timeouts, uncovered and equivalent outcomes are zero. These results are preserved under `output/testing/ticket15/review-fix/`.

## Checked Ticket07 composition

Only checked Ticket07 tip `6c9e80741fb7d04a1bdabc7096fcc8d5cf9d5850` (tree `f292cc5e000b8e82cd4b960d4c4131e329cfbe80`) was merged into this feature worktree with --no-commit after the prior freeze ended. Its supplied delivery SHA was independently verified as `c23fe414a04946131c9a6ec35fbd762ef32824956986252eb9fa24d139343746`. No root source, index, configuration or runtime was changed.

The single conflict was the service resolver chain. The resolution retains workbook/handover and vehicle movement operations behind verified identity, while preserving Ticket07 transport, file behaviour and its legacy person/date fields. Shared IPC, protected main handlers, package scripts and docs retain both lanes. Migration5 and version5 upgrade expectations remain byte-identical to302df32.

Combined source/test/build inputs:176 files, SHA256 `a4606593b8dc29b3cfaa9a7c83cb3ea31c8fbe3b3483fd142c00f1e3820c557a`. Closing documentation is excluded from that technical input map.

All16 composition steps passed: application/test typechecks, desktop and service builds, parser/sample/environment/guard checks, direct Ticket15 HTTP8/native4 and Ticket07 HTTP6/native7, PostgreSQL upgrades and native restart, and affected service/inventory/vehicle-register HTTP regressions. The direct commands are retained in `combined/final/report.json`; source inputs stayed unchanged.

Fresh affected mutations: all five Ticket15 identity/IPC and six Ticket07 workbook/handover wiring mutants were killed by their intended public assertions. There are zero fresh survivors, invalid outcomes, timeouts, uncovered or equivalent outcomes. The workbook runner independently checks13 baseline cases, exact selected-case execution, fixture/runtime cleanup inside each lease and before/after source identity.

The remaining26 Ticket15 and22 Ticket07 domain mutation results are reused only with exact target/test byte comparisons to their checked reports, recorded in `combined/vehicle-reuse.json` and `combined/workbook-reuse.json`. These are not claimed as fresh reruns of59 unchanged cases. Workbook mutation anchors and prepared hashes were refreshed for this176-input composition; a new frozen export and input map bind it to this worktree, without requiring root source bytes to match the combined files.

The first direct workbook native run was6PASS/1FAIL because this lane's wrapper accidentally imposed Pacific/Honolulu on legacy workbook code outside Ticket15. The unchanged builder parses the stored date with new Date and host-local formatting: `2026-11-05` becomes “November4” in Honolulu and “November5” in Stockholm. The original failed log/report remain immutable under `combined/final/*initial-mismatched-tz*`; the entire unchanged suite then passed7/7 on the approved Europe/Stockholm host. This qualifies that host environment only, not cross-timezone workbook correctness. Host sensitivity remains a known legacy workbook limitation. No07 expected dates or builder were changed. Ticket15's separate Europe/Stockholm/cross-host/DST assertions and their original external clock/timezone controls remain unchanged.

`combined/verified-completion.json` binds the completed reports, named-case counts, mutation evidence, byte-reuse proof and command/environment wrapper hashes to the staged technical inputs. Final commit/tree and delivery hashes are recorded in the retained `combined/final-delivery.json` after the checked merge commit.

## Reproduction and limits

Explicitly select the approved private test config and this lane's owned manifest directory. Every heavy build/typecheck/live command obtains the shared absolute live-heavy.lock before setup and holds it through cleanup. Mutators lock each selected child, without an outer lock; execution timeouts start after acquisition. Native tests use Electron/Xvfb with temporary profiles, Documents and listeners.

Named feature commands: `test:service:vehicle-stays`, `test:desktop:vehicle-stays`, `test:mutation:vehicle-stays`; Ticket07 composition uses its direct `test:service:workbooks` and `test:desktop:workbooks`. Vehicle mutation selection supports explicit fail-closed IDs. Workbook composition uses a new frozen export/input map with this worktree as sourceRoot; old root freeze metadata is never applied to changed combined files. Accepted Ticket07 test bytes are unchanged.

SAFE SHIP_CHECK preflight runs before every local commit. Input maps, log/artifact hashes, commands, RED/GREEN and mutation results are retained under ignored `output/testing/ticket15/`; the final combined artifacts are in `combined/`. Early gates refused while mutation reports were still incomplete; completed evidence was then verified against exact staged bytes. A combined workbook launcher argument error failed before fixture setup and is retained separately as launch-precondition evidence, never a mutant result.

No push, PR, master merge, deployment, phone/scanner work, bills/insurance/reminders or customer mail is claimed. Ticket07's documented large-output/envelope, malformed WorkbookFile and EBUSY coverage limits remain unchanged. This lane never operated the old inspection profile. The coordinator owns final checked root integration; the worktree is retained, including its authorized untracked local node_modules symlink.

## Checked root integration

The coordinator integrated checked feature head `17493e997057442a5d2fb037bb54b5ce5379025d` (tree `e802bfb86068c1369551b8391c6ceb7669d4dfe2`) into integration base `6c9e80741fb7d04a1bdabc7096fcc8d5cf9d5850` using a local no-fast-forward merge. All176 source/test/build inputs remain the tested `a4606593b8dc29b3cfaa9a7c83cb3ea31c8fbe3b3483fd142c00f1e3820c557a`; only these closing status/evidence documents differ from that checked feature head. The separate ship-change integration preflight verifies the exact staged technical inputs, all16 baseline steps and25 named-case counts, mutation/report/log hashes, retained domain-byte comparisons and protected local artifacts. No duplicate live baseline is claimed. The integration hash, preflight log and preservation snapshot are retained under ignored `output/testing/coordination/ticket15-integration/`. The legacy workbook timezone limitation above remains open.
