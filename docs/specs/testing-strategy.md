# Testing strategy

Confirmed direction, 4 November 2026: **more end-to-end testing, TDD and mutation testing**. This document defines the approach for implementation; no new feature tests or mutation results are claimed by writing it.

## Public boundaries

| Boundary | What it should prove | Practical limit |
| --- | --- | --- |
| Desktop user journey through the actual Electron/preload/IPC/application path | Authentication, search/filter wiring, vehicle forms, transfers, review holds, labels and handover exports work together. | Does not prove phone camera or hosted scheduling behaviour. |
| Phone user journey through the scanning website and real test service | Existing-account sign-in, project selection, code resolution, condition capture, cross-project confirmation and online-save outcomes over HTTPS. | Camera fixtures make automation repeatable; actual iPhone Safari/Android Chrome camera and decoder compatibility still need device checks. |
| Complete reminder/application operation through its public entry point | Deadline rules, authorised changes, retries, duplicate/concurrent requests and scheduled sends have the correct external outcomes. | Controlled time and external failures do not establish real-provider deliverability. |

End-to-end journeys are the main acceptance evidence. Keep the application operations as a small shared testing boundary for worker behaviour and cases that cannot be made reliable through screens. Do not add tests of private helpers just to increase a coverage figure.

Use real application logic and a disposable database across these boundaries. Model external mail/storage/time only at their public interfaces where determinism or failure injection is needed. An end-to-end test must not stub out the application operation it claims to verify. Read results through public history/detail/export interfaces rather than asserting private SQL layouts or internal method calls.

## TDD execution

1. Choose one behaviour and a boundary above. Define the expected result from the specification using a worked example or independent literal.
2. Write one test and run it. Record the relevant failure; a failure caused only by a broken environment is not the expected red result.
3. Implement only enough of the complete vertical slice to make that test pass, then rerun the relevant regression checks.
4. Repeat with the next behaviour. Keep architecture review/refactoring separate from the red → green cycle, following Matt Pocock's TDD guidance.

Start with one complete journey for each delivered capability, then add boundary/failure examples as the behaviour grows. Do not write all tests before any implementation, duplicate the implementation's arithmetic in assertions, or bind tests to internal collaboration order.

## Mutation testing

Mutation testing is required for the critical rules in delivered slices. Runner selection is open; do not assume a dependency or a numeric score has already been agreed.

| Behaviour | Example mutation the tests must detect |
| --- | --- |
| Project Days | Inclusive counting, reversed date subtraction, a same-day minimum of one, or an incorrect end date for ongoing stays. |
| Maintenance totals | Removing VAT from the entered invoice total, omitting a bill, including insurance in maintenance, or counting project-context appearances twice. |
| Reminder schedule | Wrong deadline, off-by-one advance notice, weekly repeat removed, wrong recipient group, or continued mail after completion. |
| Authentication and designation | Removing the session check or allowing an undesignated user to update deadlines or clear a hold. |
| Condition and Review Holds | Removing the photo/checklist requirement or allowing a held unit to be reassigned. |
| Evidence history | Replacing original evidence during correction or deleting an object still required by a completed handover. |
| Transfer consistency | Removing source-project conflict detection, accepting a duplicate completion twice, or updating location without corresponding history. |

Run the relevant behavioural tests against each scoped mutant. Record killed, survived, timed-out, uncovered and justified-equivalent outcomes separately. Investigate every surviving or uncovered non-equivalent critical-rule mutant and add a missing behaviour test before accepting that slice. Do not hide survivors using broad exclusions, interpret all timeouts as success, or report unexecuted mutations as verified.

Use end-to-end tests where practical, with focused public-operation tests for mutation feedback that would otherwise be too slow. Publish the command, revision, mutation scope, test selection, outcome summary and any justified exclusions with each implementation handoff. Establish the runner and performance/score policy in the first implementation slice.

## Environment and prior art

The legacy `.env` and production configuration remain production. Do not run database, Auth, Storage or email integration checks against them. Ticket 01 now supplies [explicit disposable configuration and target guards](../implementation/disposable-testing.md) **before** schema setup, deletes or uploads. An isolated schema name alone is insufficient.

Existing repository-flow tests exercise real persistence; export/photo/auth tests exercise additional surfaces; parser tests generate temporary workbooks without a database. The service-backed scripts now use disposable target guards and owned fixtures. Ticket 01 adds a native desktop journey; mobile and later feature journeys remain to be implemented.

The approved cleanup adds prior art for a complete offline CLI-to-workbook-to-parser check and six hand-seeded mutations of that sample generator. Its [scoped report](../../output/testing/sample-mutation-report.json) does not select a mutation framework for the planned features or establish their end-to-end coverage.

Use a controlled clock for calendar boundaries and schedules. For ongoing vehicle/equipment Project Days, the human confirmed `Europe/Stockholm` globally on 5 November 2026; test “today” independently of device timezone/locale. This does not reinterpret stored Event Dates or audit/Entry Time timestamps. The human also confirmed kilometres (km) for every vehicle odometer on 5 November 2026; tests must not invent per-vehicle units or miles conversion. Lower readings are allowed with a required reason and audit history; verify the actual entered kilometre value and audit history are preserved. The reason-and-audit rule covers correction, meter change and rollover. Do not introduce automatic rollover/distance arithmetic, rescaling or rounding; no additional precision interview is required for recording the displayed reading and counting usage days. Reminder timezone and overdue anchor remain separate decisions before their exact edge behaviour is asserted. Use a dedicated test environment for a real-provider smoke check, including a test mailbox and disposable storage objects, before rollout. Perform actual phone-camera, handheld-scanner and QR-print checks on the agreed devices and labels.

The human confirmed “Choose an account or enter a name” for vehicle/equipment Assigned By on 5 November 2026. When movement entry is implemented, test both an existing staff account and an entered person's name, including a responsible person different from the authenticated actor entering a past event. Preserve the entry actor independently; do not create accounts, impersonate authorization or introduce driver assignment. Past dates are already allowed. For a backdated move overlapping recorded Project Stays, the human confirmed “Require an audited correction before saving the conflicting move”: verify refusal before correction, retained audit history and no silent adjustment or accepted conflicting history. Do not infer special administrator approval.

For multiple moves on one date, verify the confirmed explicit event order independently of entry timestamps, including later entry of an earlier event. Do not infer or require actual handover times of day; same-day stays remain zero days. Repeated visits must remain separate stays and show total days at each Project. For existing assignments without a reliable start date, verify “Start date unknown” and unknown Project Days, with no invented date or zero-duration substitution. Sum known stays and visibly label affected totals incomplete. Ticket 11 is decision-complete; these documentation decisions do not implement movement acceptance or change the legacy Ticket 07 handover input. Ticket 15 becomes available after its completed decision/register blockers, prioritised after checked Ticket 07 completion; do not invent additional blockers.

On 6 November 2026 the human answered the maintenance-bill currency question with exactly **“Sek”**, normalized to **SEK**. Use SEK in future maintenance-entry and VAT-inclusive total examples: SEK 1,250 plus SEK 750 gives SEK 2,000, with vehicle-owned bills, separate insurance totals and work-date/Project Stay context preserved. All six Ticket 16 answers are reconciled and the decision ticket is complete; Tickets 14 and 16 satisfy Ticket 17's prerequisites, while Ticket 19 remains blocked by Ticket 17. Recording these answers is not software acceptance or new test evidence.

On 6 November 2026 the human answered the foreign-currency maintenance-entry question with exactly **“SEK entries only (recommended)”**. When maintenance is implemented, verify SEK-only monetary entry and refusal of foreign-currency entries through the public application path. Do not add separate foreign-currency totals, automatic conversion or invoice parsing/conversion. An original attachment must not be rejected solely because its document mentions another currency under this entry-currency decision. Preserve VAT-inclusive amounts/totals, vehicle ownership, separate insurance, historical bill context and audited bill-edit rules. This is future testing scope, not executed acceptance evidence.

On 6 November 2026 the human answered the ambiguous same-day maintenance-bill context question with exactly **“Staff choose the matching stay (recommended)”**. When maintenance is implemented, verify explicit staff selection of one of the vehicle's matching historical Project Stays for a maintenance date ambiguous across same-day moves. Use a later current project to detect silent attribution to today's project, and exercise selection of different matching stays to detect automatic first/last selection. The chosen stay supplies project context; one bill must not appear as attributed to both projects, change vehicle ownership or count twice in vehicle totals. Do not infer a requirement to block bill creation until context is selected, arbitrary nonmatching project choices, extra authorization, exact time-of-day input, new financial allocation or currency conversion. These are future behaviour checks, not executed acceptance evidence.

On 6 November 2026 the human answered the maintenance-bill correction question with exactly **“Edit it with a required reason and full audit history (recommended)”**. When maintenance is implemented, verify editing an existing bill through the public application path: an edit without a correction reason is refused, and repeated edits with reasons retain the original and all prior values in full audit history using the existing verified actor and Entry Time conventions. Read that history after reload; audit values must not become extra bills in totals. Preserve vehicle ownership, VAT-inclusive amounts, separate insurance totals and single counting. Critical-rule mutations should detect removal of the reason requirement or loss of original/prior audit values. Do not infer bill/history erasure, new credit-note/adjustment expense categories, a mandatory void-and-replace workflow, automatic reallocation after a Project Stay correction or foreign-currency conversion. This is future testing scope, not executed acceptance evidence.

On 6 November 2026 the human answered the repeat-visit maintenance-bill presentation question with exactly **“Separate stays, plus a combined project total (recommended)”**. When maintenance is implemented, verify bills grouped by each separate historical Project Stay on repeat visits to the same project, plus a combined project total across those stays. For two stays with one VAT-inclusive bill of SEK 1,250 and SEK 750 respectively, show those amounts in their separate stay contexts and a combined maintenance total of SEK 2,000; insurance remains separate and the vehicle total counts each bill once despite its contextual appearances. Detect merging the stay groups, omitting a stay from the combined total or duplicating bills in vehicle totals. Preserve vehicle bill ownership and the already-confirmed separate stays/day arithmetic. Use the confirmed unresolved/audited-reselection rule below for later context invalidation. This is future testing scope, not executed acceptance evidence.

On 6 November 2026 the human answered the later-history-correction bill-context question with exactly **“Mark unresolved and require audited reselection (recommended)”**. When maintenance is implemented, exercise both a later Project Stay correction and a void that invalidate the selected stay/date match. Verify that bill context is shown as unresolved until staff explicitly reselect a valid matching stay through an audited change. Read the previous selection/change history after reload, using existing verified actor and Entry Time audit conventions. Detect silent automatic reallocation, treating the invalid link as resolved, accepting a nonmatching reselection or losing previous selection/history. The bill remains vehicle-owned and counted once in the vehicle maintenance total while unresolved and after reselection; invoice facts and existing movement-correction rules are preserved. This is future testing scope, not executed acceptance evidence.

The phone surface is now a mobile website. Test camera permission denied/revoked, camera release on leaving the page, absent browser-native barcode detection, supported decoder formats and interrupted online saves. Browser automation with camera fixtures does not replace actual device-camera checks; optional PWA installation does not add offline scanning or background reminder scheduling.

## Ticket 20 — seven confirmed policies and private identity confirmation

On 6 November 2026 the human supplied these exact answers, reconciled in [the decision record](../tickets/vehicle-and-assets/20-valuable-kit-review-decisions.md):

| Decision | Exact answer |
| --- | --- |
| Component-list definition/updates | “Avishka and designated reviewers (recommended)” |
| Incomplete required photo/checklist | “Allow exceptions approved by a reviewer, with a reason” |
| Reviewer appointment/removal | “Avishka only (recommended)” |
| Return-hold release | “Also allow acceptance as-is, with a recorded reason and condition” |
| Appended check corrections | “Any signed-in staff member, with a reason” |
| Retention including kit retirement | “Keep indefinitely (recommended)” |
| Protected-account password reset, disable or delete | “Only Avishka or the account owner (recommended)” |

When the dependent implementation is released, verify through actual desktop/phone operations, independent authenticated HTTP and disposable persistence:

- Only Avishka/designated reviewers define/update component lists; only Avishka appoints/removes reviewers. Ordinary account management grants no reviewer powers. The coordinator’s private configuration confirmation of 6 November 2026 closes Avishka identity after exactly one GET-only existing live-account match; no raw identity/private path/value/hash is published. Production identity must never be used for automated tests. Use uniquely owned real disposable account/issuer/subject fixtures; fail closed without a configured trusted runtime principal.
- Desktop and phone outgoing/return/transfer checks require at least one clear kit-and-parts overview photo and a recorded answer/check status for every expected component. Extra photos are optional and separate photos per component unnecessary. Incomplete evidence without an explicit reviewer-approved exception cannot complete an outgoing/transfer check. Approved exceptions retain reason, verified actor, Entry Time and exactly which evidence/answers are missing/incomplete; they never fabricate complete evidence.
- Physical returns with missing/damaged parts or incomplete required evidence are recorded with a real Review Hold blocking reassignment. Exception approval, new evidence, checklist changes and corrections never automatically release it. Verify explicit reviewer release after restored completeness/usability, and explicit acceptance as-is with recorded reason, condition, trusted actor and Entry Time; read the original return evidence after reload. Anonymous/ordinary non-reviewer release or exception approval must fail without changing the hold.
- Any verified signed-in staff member can append a correction with a reason and trusted actor/Entry Time. Refuse anonymous or reasonless corrections; retain original photos/checklist answers and all prior versions in history/export. Correction permission grants no appointment, exception approval or hold-release right; a correction never automatically clears a hold.
- Completed photos, checklists, reviewer decisions and corrections remain indefinitely, including retired kits. Verify retirement/gallery changes do not expire or delete original history, and earlier snapshots remain accessible after list changes and repeated corrections.

Verify the narrow protected-account exception: ordinary staff cannot reset passwords, disable or delete protected Avishka/reviewer accounts; Avishka and the verified target account owner can. Other-account management remains unchanged. Attempt password-reset takeover and name/email recreation; user_metadata, display names, isAdmin flags and adminEmails must grant no reviewer authority. Exercise mismatched issuer and immutable subject separately, and missing trusted configuration, without using or contacting the private live identity.

Future scoped critical mutants should detect the protected-account lifecycle bypass, rejected permitted owner/Avishka actions, issuer/subject confusion, metadata/email-derived authority, missing-configuration fail-open, unauthorized list changes/appointment/exception/release, missing exception reasons or approval audit, fabricated completeness, hold bypass/automatic clearance, rejection of permitted reasoned staff corrections, forged correction actor/time, lost originals/prior versions and expiry/deletion on retirement. These are planned cases, not executed tests or mutant kills.

This final decision release is documentation only, based on checked partial integration `1fe536d4133ea15253a0bd22d1b52976c60903d8`, whose tree matches the retained six-policy checkpoint `7785f594ec8a70d0b4742f20035181429d05631b`. Verification is static: exact staged documentation allowlist, all seven confirmed answers, safe private-identity confirmation, local 18/33 versus checked root 17/33 pending integration, document links/whitespace, secret/branch checks and byte identity of all 216 accepted Ticket 17 technical inputs (digest `f28a4d7e1a4a4f110ffcb50934a0a291c94a39437345d9242a3cde41cd8eec47`). Existing product evidence is reused solely for unchanged technical bytes. No new build, product/live test, RED/GREEN, mutation or agent review is claimed. Ticket 20 is decision-complete with no remaining blockers; Ticket 21 is ready with implementation criteria unchecked. This lane performs no provider lookup or production mutation; the coordinator’s earlier read-only identity lookup is configuration evidence, not a product test. The coordinator owns checked documentation integration; partial-checkpoint artifacts/history remain retained.

## Completion evidence

A delivered slice needs its relevant end-to-end result, red/green behaviour evidence, mutation report for its critical rules, type check and bundle build. Describe any device or live-provider checks that could not run. The specification and cleanup work itself requires document/link consistency and truthful reporting of the existing code checks; it does not justify inventing tests for prose.
