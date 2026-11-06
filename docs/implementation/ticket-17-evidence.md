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
