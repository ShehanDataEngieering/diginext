# Ticket 17 — vehicle maintenance bills

Released implementation base: `cd2b61809348bae1f15be8c11587fa37c9b1f669`, technical digest `37805b9df2d6c1bfc278becc7dc782aeb93d79ec733d1954aad52997edfc2f5f` (207 inputs). The existing T3-bound branch was clean at `8e2fd930be6b0dd7c96d1768fc201fa14f16a211` and fast-forwarded to that exact checked base. No other checkout was created or edited. Coordinator owns root integration; this is local Linux implementation evidence.

Vehicle detail supports maintenance date, description and positive SEK invoice-total entry, full bill history, and yearly/lifetime maintenance sums labelled including VAT. Amount input is decimal text with at most two decimal places, stored as PostgreSQL `NUMERIC(18,2)` (up to SEK 9999999999999999.99 per invoice). Integer-cent arithmetic uses BigInt and returns decimal strings, including totals beyond a single invoice's storage bound. Invalid dates, foreign currency, exponential/grouped/negative/zero amounts and excess precision are rejected without rounding. Years derive from the bill's civil date.

Bills remain vehicle-owned. Repeated stays and corrections do not become monetary entries. The service reads maintenance records only; no insurance model/query, allocation, conversion or new expense category is introduced. Attachments and historical stay selection/reselection remain explicitly unavailable for Tickets 18/19. No context selection is required to create an invoice. Stable bill IDs, immutable originals and appended complete correction snapshots give those tickets an extension point without implementing their UI or policy here.

The typed preload API is `maintenance.history(vehicleId)`, `create(vehicleId, input)` and `edit(vehicleId, billId, input)`. New channels/types, protected main handlers, preload and declarations were added in that order. Main forwards the verified staff token to `/v1/vehicles/:id/maintenance` and `/:billId/edits`; the HTTP service independently verifies identity. Actor/time are trusted, separate from any responsible person. Renderer/client input cannot select an audit actor or timestamp. No private desktop configuration or database fallback was added.

Every edit needs a reason and expected bill revision. Original and all prior invoice facts, reasons, verified actors and entry times remain readable in the public history and native audit disclosure. PostgreSQL prevents update/delete of originals and prior corrections. The current effective invoice counts once. A vehicle row lock serializes saves and edits; request IDs recognize identical retries and reject changed reuse. Distinct stale edits conflict. A failed transaction creates no audit version, total change or successful UI state; the form retains entered values for retry.

Migration 9 alone is appended after migration 8. Released migration/schema bytes remain unchanged apart from importing/appending the new entry in the migration list. Both new tables and identity sequences have revoked PUBLIC/anon/authenticated grants; tables have RLS and restrictive deny policies. Upgrade checks include an 8→9 ledger failure/rollback/retry, default-grant traps scoped to the owned schema, restrictive-policy positive controls, legacy vehicle preservation and repeated startup. No global Data API or Storage policy was changed.

## RED/GREEN and verification

- Genuine first native RED: signed in through real Supabase, registered `BILL 17` through UI, opened its details, then failed because `Add maintenance bill` was absent. The smallest full UI→protected IPC→authenticated HTTP→PostgreSQL implementation made it green.
- Next native RED: persisted invoice lacked `Edit bill`. The appended audit implementation made required-reason, real fault/retry and full-restart correction checks green.
- Concurrent-save RED: identical requests returned `[201,503]`. Receipt recognition under the vehicle lock made both return one saved invoice, preserving actor/time and counting once.
- Consolidation exposed an actual stale-read race: an earlier empty maintenance response overwrote a successful save. A real loopback proxy delayed the actual authenticated HTTP GET bytes without replacing action/result data; the native test reproduced SEK 1250.00 reverting to zero. A response-generation guard now rejects reads older than the accepted save. Its targeted mutation is included.
- The rejected consolidation also encountered a PostgreSQL schema-cleanup deadlock. Each retained owned schema manifest was recovered explicitly through the guarded recovery tool under the lease. The two interrupted attempts are retained separately as `qualification-rejected` and `qualification-rejected-2`; neither is acceptance or a mutation kill. After a second reproduction in the existing vehicle-detail regression, the test fixture helper gained up to two retries of its exact owned DROP only for PostgreSQL deadlock code 40P01, whose transaction has rolled back. Other errors still retain the manifest and fail. No product query or shared remote cleanup policy was changed.
- Existing correct rules were characterized without speculative production changes. Native authorization test initially had a harness-only `require` scope error; corrected by passing the owned app path. This was not a product RED or mutation kill. The movement helper's expected status was corrected from 201 to the existing endpoint's 200.

Final consolidation, exact input map, scoped mutations and review results are recorded in the qualification artifacts described below. Type checking includes source and tests. Safe shipping checks build desktop/service into unique temporary outputs under the heavy lease, then run parser, generated-workbook round trip and environment checks. The guard reads only `/home/shehanp12/Projects/test/diginext/.env.test.local` before fixture setup. All live/native children use uniquely owned schemas/accounts/profiles/Documents/ports, isolated Xvfb and cleanup through finally. The static mutation parent is unlocked and leases each child separately; runtime limits start after acquisition and queue wait is reported separately.

No accepted broad 59/57-case run is repeated. Unchanged historical handover/equipment/photo/workbook logic retains the checked base's byte-attributed evidence. This ticket reruns affected vehicle register, vehicle stays and upgrades alongside its own journeys. Unchanged workbook civil-date checks retain the accepted Stockholm-host qualification; Ticket 15 cross-host/DST controls remain in the affected stays run. Earlier unrelated visible 6PASS/1FAIL plus one unreproduced diagnostic remain separate and are not reclassified.

## Reproduction and limits

Use `bash scripts/check-ticket17.sh` for safe local checks. Run the static parent with a fresh absolute report directory:

```bash
DIGINEXT_MAINTENANCE_PHASE=baseline \
DIGINEXT_MAINTENANCE_REPORT_DIRECTORY="$PWD/output/testing/ticket17/qualification" \
node --import tsx test/mutation/maintenance.ts
```

Then use `DIGINEXT_MAINTENANCE_PHASE=mutate` with identical inputs and the same directory. No outer flock. Reports contain source/mutant/log hashes, selected assertions, outcomes, queue/runtime metadata and cleanup parity. Only intended behavioral assertion failures count as kills; signals, preconditions, service/transport failures and timeouts do not.

Insurance inclusion is structurally outside this slice: there is no delivered insurance input/table/query to mutate. The report explicitly excludes inventing a synthetic insurance feature. A doubled monetary-total mutant and repeated-stay behavior cover duplicate counting without claiming Ticket 19 context acceptance. Attachments, context resolution, Windows/macOS installers, real production configuration and deployment remain unqualified. No push, PR, root merge, deployment or customer email was performed.

## Checked baseline

The buildable checkpoint is `6e7c36253c7461b536061d8f53eac5e6abb488b8` (tree `c27061ee5a846155712168ef253e8323a7598288`). Its final consolidated baseline passed **39 cases**: six maintenance HTTP, five maintenance native, eleven affected vehicle-register, twelve affected vehicle-stay and five upgrade/restart cases. All groups have exact input/log hashes and empty fixture-manifest parity. The shipping preflight also passed type checks, desktop/service bundles, 13 parser checks, two workbook round-trip checks and nine environment checks, plus staged secret/branch checks and byte verification of every staged technical input against that baseline.

The 216-input technical digest is `f28a4d7e1a4a4f110ffcb50934a0a291c94a39437345d9242a3cde41cd8eec47`. Against the released 207-input base, 195 inputs are unchanged, twelve changed and nine are new. `output/testing/ticket17/reuse-map.json` records every before/after hash and the proof that released migration bodies/schema are unchanged. This is byte-attributed reuse of prior historical handover/equipment/photo/workbook acceptance, not a fresh run or a new whole-app score.

## Final scoped mutation acceptance

All **27** scoped non-equivalent mutants executed one selected public-operation/native test each and were killed by their intended behavioral assertions. There were zero survivors, timeouts, invalids, uncovered mutants or equivalent-mutant claims. Every child reports cleanup parity, no signal and no executor error. Scope covers VAT removal, omission/double counting, bill-date year, precision, currency/date validation, rounding, create/edit receipt loss or changed reuse, reason removal, stale edits, original/prior audit loss, vehicle read ownership, verified actor, independent HTTP/main IPC denial, table/sequence ACL, RLS/restrictive policy, immutable history, late-read overwrite and failed-save dismissal. Insurance inclusion and future context/attachment behavior remain explicit outside-slice exclusions; both review axes accepted those exclusions.

The dedicated guarded artifact build records seven desktop/service output-file hashes in `build-manifest.json`, tied to the same technical digest. The temporary output is removed after hashing; no running bundles are overwritten. Early slice and rejected-consolidation logs are retained as diagnostic history, separately from the final accepted baseline/mutation manifests.

The fresh reviews below examined checkpoint `6e7c36253c7461b536061d8f53eac5e6abb488b8` after the actual consolidated baseline. Both were native, read-only Matt axes at the inherited model/reasoning/priority settings. No extra implementation, QA or exploration agents ran, and no source fixes were required after review.

## Standards

Standards: no material findings.

The diff follows the documented IPC/type boundaries, protected main handlers, independent HTTP authentication, public-only desktop configuration, and append-only migration rules. Migration 9 deliberately protects both tables and sequences; released migrations remain unchanged.

The public-operation and native tests exercise real persistence, audited corrections, failure recovery and concurrency. The bounded fixture cleanup retry targets only its owned schema after PostgreSQL deadlock rollback.

Insurance/context mutation exclusions fit the released Ticket 17 scope; implementing those later capabilities here would exceed it.

Findings: 0 documented-standard violations; 0 actionable smell findings. Review was read-only; no checks were rerun.

## Spec

Spec: no material findings.

The checked implementation covers Ticket 17’s vehicle-owned SEK invoice entry, complete history, VAT-inclusive bill-date yearly/lifetime totals, precise amounts, reasoned corrections retaining original/prior facts and verified actor/time, protected IPC, independent HTTP authentication, failure recovery and migration 9 protection.

The completed baseline records 39 passing cases with verified cleanup. Scoped mutations remain the parent’s acceptance gate.

Insurance/context exclusions are justified: Ticket 17 has no insurance source to include, while repeated-stay tests and the doubled-total mutant address duplicate counting. Attachments and context selection/reselection remain honestly pending for Tickets 18/19, as required by the release. No unrequested financial policy or future UI was added.

Spec findings: 0.

Standards: 0 findings, no worst issue. Spec: 0 findings, no worst issue.

## Exact local artifact hashes

Paths below are relative to this retained worktree’s `output/testing/ticket17/`. Raw logs and generated manifests remain local, outside the commit.

| Artifact | SHA-256 |
| --- | --- |
| `qualification/input-map.json` | `ffc4a6ac13eb5f75b251714dbbe57c366bba0e1cdd09108ed3290708f3289135` |
| `qualification/baseline.json` | `fe0565f1ad6118e2e5937d70110249aeacc620964484c376e4fb57fb17b4e684` |
| `qualification/mutations.json` | `1fdba3bdc698e64cfe57a9c884a49c4dad6c9374cef54660546b88209a3de3dc` |
| `reuse-map.json` | `28efa051042601be92769c7b2150dd5486231190d9d57dc3c62c65f953803b02` |
| `build-manifest.json` | `f9134e89da048ce52e884d74c19f955f530bebbbba570ebf7954ad3f0e9cb95e` |
| `reviews/standards.md` | `14896278b8ba4726ce03fe8e0af0e465d363ddb3b745860e793ecfe5397ab29b` |
| `reviews/spec.md` | `0198bd150b1bbc2752d691d5d5c4875e0f6aef7e3780b8d54d0b215df08835c3` |
| `checkpoint-preflight.log` | `68de360f48bfcff72e16f6c0c7348339384e1c8ab63c8fe86689c2fd50076b75` |

The final delivery manifest records the completed branch/commits/tree, every retained evidence-file hash, exact lease cleanup checks and unchanged root boundary. Feature implementation is locally complete; coordinator root integration is separate.

## Checked coordinator integration

The coordinator verified all216 committed technical input hashes against the accepted map, all112 evidence artifact hashes,39 actual passing cases,27 intended one-case mutant failures with clean leases, both fresh review reports,195 reused inputs and unchanged released migrations1–8. A separate exact staged-tree ship-change preflight passed before local no-ff integration into `feat/new-requirements`. Only closing progress/evidence docs differ from feature `ed17165e5b495cf2ff36cea632fc79df4a02af21`; no accepted live baseline was repeated. Root protected artifacts/configuration and recovery ref were preserved. Tickets18/19, Windows/macOS installers and production remain outside this acceptance.
