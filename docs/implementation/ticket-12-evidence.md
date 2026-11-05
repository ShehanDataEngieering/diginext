# Ticket 12: equipment Project Stays

Implementation is in the single T3-bound worktree `/home/shehanp12/.t3/worktrees/diginext/feat-ticket-12-item-unit-project-stays`, branch `feat/ticket-12-item-unit-project-stays`. Initial binding was clean at `f25f9607cf2eac436e1850a7da0995b7e8cc4d5b`, tree `eb3339b98b125c33a92736e5095dab458ec448d4`. Checked Ticket 09 integration `8e2fd930be6b0dd7c96d1768fc201fa14f16a211` was merged with `--no-commit` in this same worktree after preserving the prepared source and RED evidence. No other checkout was created or edited. Qualification is in progress; the acceptance section below will be closed only after checks, mutants and independent reviews finish.

## Behavior and transaction boundary

Staff enter an actual Event Date, explicit Event Order and either a person's name or an existing staff account. Account names are snapshotted through the existing trusted account capability. Verified Entry Actor and database Entry Time remain separate. Audit/inspection dates, workbook export metadata and current time do not supply historical movement dates.

Every production assignment entry point reaches the shared history append inside its actual operation transaction:

| Entry point | Complete trusted operation |
| --- | --- |
| Assigned creation | Create identity, append initial movement and set current assignment |
| Unit edit, including retirement | Lock current unit, validate movement source/revision, append and save original metadata/gallery behavior |
| Single return/transfer, project assignment and bulk transfer | Validate all selected sources, append each movement and perform existing assignment/transfer-log writes |
| Workbook reconciliation | Record moved serialized identities, new serialized identities, new manual identities and manual quantity reductions in the reconciler's transaction |
| Reconcile-only handover annotation | Preserve movements/revisions while retaining the existing selected-project annotation and skip rules |
| Handover closeout | Record returns, retirements and transfers alongside header, item metadata, photos, transfer log and project completion |
| Project archive | Record actual dated returns with project status and existing transfer semantics |
| Trusted legacy intake | Record current assignments with unknown historical dates, person, actor and entry time; disclose earlier gaps |

The operation receipt, history and current state commit together. A saved request can complete again without another identity, move or handover; request-ID reuse with a different payload conflicts. Source and revision checks reject stale and concurrent consumption, including an edit/import whose requested destination has already become current and an archive whose captured units have all left. Full reconciliation verifies relevant current and previously captured project identities before annotation or quantity changes. Assignment writes share a schema-scoped transaction advisory lock so closeout selection cannot miss a concurrent assignment; history reads use one MVCC snapshot without that lock. Repository transaction nesting uses the existing transaction adapter rather than opening an independent commit.

Responsible-account lookup occurs once per complete operation, outside its database transaction and locks. A short receipt read replays completed work before that lookup; the actual operation transaction rechecks the receipt after preparation. A concurrent completion can also be recovered if provider preparation fails. Every unit in a batch receives the same trusted snapshot. No external provider request occurs inside history append or correction persistence.

Public unit and project views retain separate repeated visits and totals. Monday to Tuesday is one Project Day; same-day is zero. Ongoing days use Europe/Stockholm civil today globally, including DST and host-timezone controls. Legacy starts show **Start date unknown**, unknown days and incomplete known-day totals. Removed quantity-only identities retain historical stays internally while current stock, dashboard and unit lists exclude them. No visible serial or scanning identity is invented.

Conflicting backdated moves require a separately saved correction first. Corrections and voids preserve originals, verify the effective chronological/source chain, record the verified actor and reason, and update current assignment/revision atomically. A completed correction retry returns current public history after a later move without duplicating its audit. Native failed forms retain their values and request identity; a delayed real list response cannot erase a movement failure.

## Migration and public-only composition

Migration 7 follows unchanged released migrations 1–6 and the frozen PostgreSQL schema. It adds movement revision/removal/gap metadata, private equipment movements, audited corrections and complete-operation receipts. All three new tables intentionally enable RLS, revoke PUBLIC/anon/authenticated privileges and install restrictive deny policies. Both identity sequences are explicitly revoked. This protection is independent of migration 6's named list of earlier tables.

The new access case uses unsafe defaults confined to its uniquely owned schema, real movement/correction/receipt rows, existing-row role positive controls, ACL denials and restrictive-policy denial despite owned permissive grants. It also proves denied updates, deletion, insertion and sequence use. Earlier inventory and private-Storage controls remain in the combined scope. No shared tenant exposure, production grants or Storage policies are changed.

Renderer operations use typed `window.api`, protected main IPC, typed preload declarations and authenticated service HTTP. Distributed main remains public-only; trusted setup applies migrations before desktop startup. Ticket 08's account capability and Ticket 15's movement/calendar/correction implementation are preserved. Ticket 13's immutable handover evidence remains separate; historical workbook lookup is not claimed as delivered here.

## TDD and qualification records

Ignored evidence is under `output/testing/ticket12/` in this worktree. The first genuine native RED qualified actual sign-in, creation, saved assignment, inspection metadata and the visible In Use row before failing on absent public history. Its test expression is byte-identical in the aligned GREEN, including project history and full Electron restart: SHA-256 `84e4ecbd89ebaf3138e911c1ee442fc18063208ee2acdb6fa550e51a896ee5e2`. `unchanged-native-tdd.json` records the comparison against preserved pre-alignment bytes. Ticket 09 controller/startup adaptation is separate from that test expression.

Each vertical slice retains its original RED, implementation GREEN and any diagnostic/refined attempt. Native TDD also exposed an immediate edit/list revision race, a cramped project-selection table and delayed list/error replacement. Their fixes preserve the real persistence actions. Existing toast dismissal uses its actual Close control after confirming success; no force-click or widened assertion timeout is used.

Qualified real database faults fire only after earlier history/current-state/transfer/metadata writes are observed inside the actual batch, import, edit, correction, closeout or archive operation. Public full-state comparisons prove rollback, followed by identical-input retries. Native retry evidence observes actual main HTTP requests and delays an actual list response; it does not substitute an application result. OS picker selection, external clocks, owned database triggers and provider failures are the documented seams.

The preliminary consolidated attempt passed 21 HTTP cases, then stopped on the source-freeze guard when its lease metadata/argument harness was corrected. It is retained as preliminary evidence, not accepted final qualification. The corrected harness checks the actual selected fixture directory and sends only required overrides in child command arguments.

All heavy commands and live test children acquire the shared `flock` before setup and hold it through cleanup. Mutation parents remain unlocked; each selected child acquires/releases independently, with timeout starting after acquisition and queue time recorded separately. Only the explicitly selected approved disposable config is used. Fixture schemas, Auth identities, Storage objects, Electron profiles, Documents and displays are uniquely owned and bounded.

## Acceptance

Pending the post-review consolidated baseline, critical-mutation classification and exact-tree shipping preflight. Both independent axes and the owner's five bounded RED/GREEN fixes are recorded below. No queue completion is claimed yet.

## Independent reviews and bounded fixes

The two required fresh native read-only axes compared checked base `8e2fd930be6b0dd7c96d1768fc201fa14f16a211` with green checkpoint `a3129f8cf7c56f88e373935b087a6decb0d29c0d`, tree `1f90446c7cfb627002a0d85cbbafba3695173750`. Standards found two material issues (one documented PostgreSQL guidance breach and one correctness judgment); Spec found three material stale-source gaps. No additional reviewers, implementation agents, review edits or live review actions were used.

The owner reproduced and fixed all five findings with actual RED/GREEN regressions:

- Stale edit and stale workbook intent each returned 200 after another move had already reached the requested project. They now return 409 before annotation and preserve full public state.
- Archive accepted obsolete nonempty sources after every unit departed. It now compares the supplied set even when the current set is empty.
- Correction selectors remained active while a save response was pending. The native regression qualifies the real committed correction first, then proves selectors are disabled and the next correction form remains usable after the response completes.
- A two-unit account-selected operation performed two provider lookups while holding the assignment lock. The regression now drives all seven operation paths with one trusted snapshot each, and completed retries after account deletion make no responsible-account lookup.

Additional qualified concurrency cases cover manual identities departing a captured project, uncaptured arrivals, isolated source/revision errors, and two identical requests preparing concurrently. The latter exercises both normal completion and an allowed external provider-failure seam after the first request commits. Public history, current assignment and transfer count prove one logical completion. `reviews-original.json` retains the independent findings; `reviews.json` records the owner's evidence and dispositions. This is not represented as a new zero-finding independent review.

The initial 36-case baseline and partial mutation pass remain historical evidence. That pass stopped at a safe child boundary after the first review regression changed the frozen input set: 18 selected, 17 intended kills and one invalid result that hit an earlier stale assertion. None is counted in the final fresh mutation scope. The post-review candidate freezes 202 technical inputs at `6f41252299d3752720453e6a6dff8625bd2004c2e07bb885e9666b722dcb044b` and declares 43 baseline cases plus 51 scoped critical mutants. Its final acceptance remains pending until the reports complete.

## Limits retained

These are focused equipment and affected prior-workflow checks, not a whole-application mutation score or production audit. The existing Ticket 07 workbook builder's host-local date behavior remains a known limitation; its regressions run on a Europe/Stockholm host without changing expected dates. Ticket 15 retains its own explicit clock/DST/cross-host controls. Linux packaged qualification does not establish Windows/macOS installers or production rollout. Decisions 16, 20, 23, 27 and 29 and provisional Q21 remain unchanged.
