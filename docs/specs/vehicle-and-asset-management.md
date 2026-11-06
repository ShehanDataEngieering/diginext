# Vehicle, scanning and valuable-equipment management

Status: agreed product scope with explicit open decisions, 4 November 2026. Terms follow the [Diginext glossary](../../GLOSSARY.md). Testing follows the [confirmed strategy](testing-strategy.md). The [review context](../review-context.md) records existing defects and prerequisites, not completed fixes.

## Problem Statement

Staff need to know which project has a vehicle or valuable piece of equipment, how long it has been there, and what condition it was in at handover. Current assignments and editable galleries cannot reliably answer those historical questions. Site staff also need a focused way to scan equipment and take condition photos from a phone.

Vehicle maintenance bills must remain attached to the vehicle while being visible in the context of the project where the work occurred. Finance and Avishka need insurance and inspection reminders even when every desktop app is closed. The present application has no vehicle feature, phone scanning surface or hosted reminder worker.

## Solution

Add a vehicle-first desktop view containing vehicle details, its current project, historical project stays, displayed mileage, maintenance bills, insurance and inspection information. Show a project's assigned vehicles and the maintenance that occurred during a vehicle's stay. Keep maintenance and insurance totals separate.

Add one mobile-friendly scanning website for Android and iPhone, focused on signed-in scanning and condition capture. Staff open it in their phone browser, select a project once, then scan the existing Serial/IDs of individual units. Desktop staff can use a handheld QR/barcode scanner and print QR labels. Quantity-only equipment stays in the existing manual desktop workflow.

Staff can mark individual units as valuable. A dedicated view shows their current projects and project days. Required handover photos and parts checklists preserve evidence; damaged or incomplete returns enter a review hold. A hosted reminder process sends insurance emails to Finance and inspection emails to Avishka according to recorded deadlines.

## User Stories

1. As an inventory coordinator, I want a Vehicles entry above Settings, so that I can open vehicle management directly.
2. As a coordinator, I want to record each vehicle's registration, type and owner, so that I can identify it consistently with the insurance tracker.
3. As a coordinator, I want to select a vehicle and see its complete information, so that its assignments, mileage, bills, insurance and inspection details are available together.
4. As a coordinator, I want to assign a vehicle to a project, so that the site holding it is clear.
5. As a project lead, I want to see my project's assigned vehicles, so that I know which vehicles are on site.
6. As a coordinator, I want the actual handover date and displayed mileage recorded on assignment, so that the start of the stay is documented.
7. As a coordinator, I want the date and displayed mileage recorded on return or onward handover, so that the completed stay has both readings.
8. As a coordinator, I want to see a vehicle's earlier project stays, so that its location history remains available after a move.
9. As a coordinator, I want project days calculated as calendar-date differences, so that Monday to Tuesday counts as one day and a same-day return counts as zero.
10. As a coordinator, I want an ongoing stay counted up to today's date, so that its displayed duration remains current.
11. As a member of staff, I want to record an actual past handover date separately from the entry time, so that late entry does not change the event's history.
12. As a coordinator, I want assignment-person information distinguished from a driver, so that “Assigned By” does not become driver assignment.
13. As Finance, I want each maintenance bill recorded against its vehicle with a work date, description and amount, so that the vehicle retains its full cost history.
14. As Finance, I want to enter invoice totals including VAT, so that maintenance amounts and totals match the agreed accounting view.
15. As Finance, I want an optional photo or PDF of the original maintenance bill, so that supporting evidence can accompany the entry.
16. As Finance, I want yearly and overall maintenance totals on a vehicle, so that I can review its costs over time.
17. As Finance, I want maintenance and insurance totals displayed separately, so that their meanings remain clear.
18. As a project lead, I want to see vehicle maintenance that occurred during its stay at my project, so that I can review the relevant work without taking ownership of the bill.
19. As Finance, I want access to the vehicle's complete bill history from that project context, so that bills from other stays remain discoverable.
20. As Finance, I want company, policy number, start date, expiry date and premium recorded for vehicle insurance, so that the policy can be reviewed in one place.
21. As Finance, I want policy status and days remaining, so that approaching expiry is visible.
22. As Finance, I want automatic renewal emails delivered while all staff computers are off, so that reminders do not depend on someone opening the application.
23. As Avishka, I want inspection reminders sent to me, so that I can arrange inspection in time.
24. As authorised staff, I want to enter the official next inspection deadline, so that reminders use the correct vehicle-specific date.
25. As authorised staff, I want default reminders 60, 30 and 7 days before each deadline with a per-vehicle schedule, so that notice can be adjusted where necessary.
26. As a reminder recipient, I want weekly overdue emails until completion and the next deadline are recorded, so that unfinished renewals and inspections remain visible.
27. As Avishka or designated staff, I want to update renewals and inspection deadlines, so that these records are maintained by the agreed people.
28. As a site worker, I want one mobile-friendly scanning website on Android and iPhone, so that I can use my phone browser without a separate native app installation.
29. As a site worker, I want to sign in with my existing desktop account, so that I do not need a separate identity for mobile work.
30. As a site worker, I want to select the destination project before scanning, so that a series of assets can be assigned to the same project.
31. As a site worker, I want the phone camera to read QR codes and barcodes containing existing Serial/IDs, so that labels identify the correct physical units.
32. As a desktop worker, I want to use a handheld QR/barcode scanner, so that I can scan units at the office or store.
33. As a desktop worker, I want printable QR labels with the Serial/ID also shown as text, so that existing units can be labelled and identified by eye.
34. As a site worker, I want to see the asset's current project and confirm a cross-project transfer, so that scanning does not silently move another site's equipment.
35. As a site worker, I want the selected project retained after a successful scan, so that I can continue without selecting it repeatedly.
36. As a site worker, I want success shown only after the assignment and required evidence have saved, so that a failed request is not mistaken for a completed move.
37. As a site worker, I want an internet-required message when saving is unavailable, so that I know the first version cannot queue work offline.
38. As a desktop worker, I want quantity-only items to remain manually managed, so that scanning does not invent identities or counts for them.
39. As a coordinator, I want to mark individual Item Units as valuable, so that selected equipment gets extra controls without changing Item categories.
40. As a coordinator, I want a dedicated valuable-equipment view with current project and stay history, so that expensive equipment such as Fluke equipment and splicing machines is easy to follow.
41. As a coordinator, I want valuable-equipment usage expressed in project days, so that I can see usage without an invented daily charge or recovery calculation.
42. As a site worker, I want condition photos optional for ordinary units, so that normal scanning stays focused.
43. As a site worker, I want condition photos required for valuable units when sent, returned or transferred, so that each required movement has evidence.
44. As a site worker, I want one clear overview photo of a valuable kit and its included parts, with extra photos allowed, so that completeness can be checked without photographing every component separately.
45. As a site worker, I want a parts checklist alongside valuable-kit photos, so that included, missing and damaged parts are recorded explicitly.
46. As a member of staff, I want to record a physical return even when parts are missing or damaged, so that the recorded location reflects what actually returned.
47. As a coordinator, I want such a returned unit held for review and blocked from reassignment, so that an unresolved kit is not sent straight to another project.
48. As Avishka or a designated reviewer, I want to clear a review hold, so that a reviewed unit can become eligible for assignment again.
49. As a reviewer, I want original completed-handover photos and checklist answers retained, so that later gallery or checklist changes do not rewrite the evidence.
50. As a reviewer, I want corrections recorded separately from the original check, so that both the original evidence and its correction remain available.
51. As a coordinator, I want to search transfers by an asset's visible Serial/ID, so that I can follow its movements between projects.
52. As a coordinator, I want transfer search to work together with the existing project filter, so that I can narrow the history without losing the search term.
53. As a member of staff, I want completed handover exports to retain the relevant unit evidence after units have moved away, so that the exported handover remains useful.
54. As a member of staff, I want the same assignment and review rules enforced from every entry point, so that desktop edits or imports cannot bypass controls that apply to scanning.

Provisional Q21 story, pending client confirmation: As a site worker, I want an unknown code to show “Asset not found” and let me continue, so that known assets can still be scanned while new registrations remain on desktop. This behaviour is not yet a confirmed requirement.

## Implementation Decisions

### Confirmed product decisions

- Vehicles are assigned to Projects. Driver assignment is excluded. Retain registration, type, owner, handover dates and displayed odometer readings. On 5 November 2026 the human confirmed **“Kilometres (km) for every vehicle”** for displayed handover odometer readings: kilometres apply globally, with no per-vehicle unit choice or assumed miles conversion. The human also confirmed **“Allow it with a required reason and audit history”** for a lower reading after correction, meter change or rollover. Preserve the actual entered kilometre value and audit history, with no automatic rollover/distance arithmetic, rescaling or rounding inferred. The reason-and-audit decision covers correction, meter change and rollover; no extra precision or arithmetic choice blocks recording the displayed reading. A vehicle detail view is the main point of access, with project-context views alongside it.
- Project Days use date differences, with today's date as the end of an ongoing stay. On 5 November 2026 the human confirmed **“Europe/Stockholm for everyone”**: use that timezone's current civil date globally for ongoing vehicle/equipment Project Days, independent of the device locale/timezone. This does not reinterpret stored Event Dates or audit/Entry Time timestamps. Preserve Event Date and Entry Time separately. Historical gaps must remain identifiable rather than receiving invented dates.
- On 5 November 2026 the human confirmed **“Choose an account or enter a name”** for Assigned By on vehicle/equipment handovers. The responsible person may be an existing staff account or entered person's name and may differ from the authenticated actor recording a past event. Keep those identities separate; do not infer account creation, authorization impersonation or driver assignment. This decision applies to upcoming movement work, without retrofitting the legacy Ticket 07 handover fields.
- Past Event Dates are allowed. On 5 November 2026 the human confirmed **“Require an audited correction before saving the conflicting move”** for a backdated move overlapping recorded Project Stays. Resolve the conflict through an audited correction before saving that move; do not silently adjust other stays or accept overlapping conflict as valid history. No special administrator approval is implied by “audited”. Upcoming movement work consumes this rule; the Ticket 07 transport migration does not retrofit it.
- On 5 November 2026 the human confirmed **“Explicit event order, separate from entry time”** for multiple vehicle/equipment moves on the same date. Keep that explicit sequence independent of Entry Time, without deriving or requiring an actual handover time of day from the entry timestamp. Same-day stays remain zero days. Repeated visits remain separate Project Stays, with total days at each Project shown alongside the individual stays.
- For existing vehicle/equipment assignments without a reliable start date, the human confirmed on 5 November 2026: **Show “Start date unknown” and unknown days; label totals from known stays as incomplete**. Never invent start dates or treat unknown duration as zero. Sum known stays and visibly label affected Project totals incomplete, while retaining separate visits. Ticket 11 is decision-complete after this reconciliation; Ticket 15 is unblocked by decisions and Ticket 14, with implementation prioritised after checked Ticket 07 completion. No movement software acceptance is claimed by these documentation decisions.
- Maintenance Bills belong to Vehicles. Each has a maintenance date, description, VAT-inclusive invoice total and optional original photo/PDF attachment. On 6 November 2026 the human answered the maintenance-bill currency question with exactly **“Sek”**, normalized to **SEK** for maintenance entries. Show yearly and lifetime maintenance totals, labelled as including VAT, separately from insurance totals. Project context comes from the work date and historical Project Stay.
- On 6 November 2026 the human answered the foreign-currency maintenance-entry question with exactly **“SEK entries only (recommended)”**. Maintenance monetary entries use SEK only. No foreign-currency entry, separate foreign-currency totals or automatic conversion feature is introduced. This resolves the currency/mixed-currency decision. The entry-currency rule does not ban an original attachment solely because its document mentions another currency or introduce invoice parsing/conversion.
- On 6 November 2026 the human answered the ambiguous same-day maintenance-bill context question with exactly **“Staff choose the matching stay (recommended)”**. When a maintenance date is ambiguous across same-day moves, staff explicitly select one of the vehicle's matching historical Project Stays. Do not silently choose today's project, the first or last matching stay, or attribute one bill to both projects. Selection resolves historical context; the vehicle retains bill ownership and vehicle totals count the bill once. This answer does not specify a requirement to block bill creation until context is selected, or imply arbitrary nonmatching projects, extra authorization, exact time-of-day input, financial allocation or currency conversion.
- On 6 November 2026 the human answered the maintenance-bill correction question with exactly **“Edit it with a required reason and full audit history (recommended)”**. Staff edit the existing maintenance bill with a required correction reason. Full audit history retains the original and all prior values, following the existing verified actor and Entry Time audit conventions. The vehicle continues owning the bill; amounts remain VAT-inclusive, insurance totals stay separate and each bill counts once. This decision does not authorize erasing the bill or its history, introduce credit-note/adjustment expense categories, require a void-and-replace workflow, or decide automatic reallocation after a Project Stay correction or foreign-currency conversion.
- On 6 November 2026 the human answered the repeat-visit maintenance-bill presentation question with exactly **“Separate stays, plus a combined project total (recommended)”**. Group maintenance bills by each separate historical Project Stay when a vehicle visits the same project more than once, with a combined project total across those stays. Bills remain vehicle-owned; per-stay and project-context appearances do not duplicate the vehicle total, which counts each bill once. Keep VAT-inclusive maintenance sums separate from insurance. This confirms bill presentation/context while preserving the already-confirmed separate Project Stays and Project Days arithmetic.
- On 6 November 2026 the human answered the later-history-correction bill-context question with exactly **“Mark unresolved and require audited reselection (recommended)”**. When a later historical Project Stay correction or void invalidates the selected stay/date match, mark the bill's Project Stay context **unresolved**. Staff must explicitly reselect a valid matching stay through an audited change, retaining the previous selection and change history under the existing verified actor and Entry Time conventions. Do not silently reallocate the bill or treat the invalid link as resolved. The vehicle still owns the bill and its maintenance total counts the bill once. This concerns context validity/reselection, without rewriting invoice facts or the already-agreed movement-correction rules. All six Ticket 16 answers are reconciled: it is decision-complete, without software acceptance. Tickets 14 and 16 satisfy Ticket 17's prerequisites; Ticket 19 still waits on Ticket 17.
- Insurance records hold company, policy number, start/expiry dates and premium; the supplied tracker uses SEK for premiums. Do not silently combine different currencies or infer VAT-exclusive amounts.
- Use the manually entered official Inspection Deadline. Do not infer a recurring annual deadline solely because a vehicle is three years old.
- Run reminders outside the desktop app. Insurance goes to configurable Finance recipients; inspections go to Avishka. Default advance reminders are 60/30/7 days, editable per vehicle. Outstanding deadlines continue weekly until completion and the next deadline are recorded. Avishka and designated staff may update renewals and inspection deadlines.
- The follow-up delivery preference is one mobile-friendly scanning website for Android and iPhone, using existing staff accounts, camera QR/barcode reading, condition capture and online saves. Handheld scanners connect to desktop in the first version. The web framework/hosting remains to be chosen; optional PWA/home-screen installation is not required for the first version, and separate native iOS/Android packages are outside this phase.
- Scans identify existing individually identified units by Serial/ID. Select a project before repeated scanning. Confirm moves from another project and satisfy condition requirements before completion. Quantity-only items remain manual on desktop; no separate scanning identity is introduced.
- Valuable is a flag on an Item Unit. Require the applicable photos and kit checklist at outgoing, return and transfer checks; at least one clear overview of the kit and parts is required, with extra photos allowed. Do not require a separate photograph per component.
- Record a problematic physical return, place the unit on a Review Hold and block reassignment until Avishka or a designated reviewer clears it. Preserve completed Evidence Snapshots and record corrections separately.
- On 6 November 2026 the human confirmed **“Avishka and designated reviewers (recommended)”** for defining/updating valuable-kit component lists, and **“Avishka only (recommended)”** for appointing/removing designated reviewers. Ordinary account-management access grants no reviewer capability or appointment authority. Avishka's existing live identity is confirmed by the coordinator's private configuration confirmation of 6 November 2026; no raw email/subject/issuer URL, private storage path/value or identity hash is published.
- The human confirmed **“Allow exceptions approved by a reviewer, with a reason”** for incomplete required kit photos/checklists. Desktop and phone outgoing, return and transfer checks require the overview photo and a recorded answer/check status for every expected component, subject to that explicit exception. Retain the reason, verified approval actor and Entry Time, and exactly which evidence/answers are missing or incomplete. Never fabricate a complete check. Physical returns with missing/damaged parts or incomplete required evidence are still recorded with a Review Hold blocking reassignment; exception approval does not release it.
- The human confirmed **“Also allow acceptance as-is, with a recorded reason and condition”** for return-hold release. Avishka or a designated reviewer explicitly releases the hold after completeness/usability is restored or by accepting the kit as-is with a reason and condition. Retain the verified decision actor, Entry Time and original return evidence. Exception approval, later evidence, checklist edits and corrections never automatically clear a hold.
- The human confirmed **“Any signed-in staff member, with a reason”** for appending a correction to a completed valuable-kit check. Any verified signed-in staff member may append a reasoned correction with trusted actor/Entry Time, retaining original photos/checklist answers and all prior versions. Correction permission grants no reviewer appointment, exception approval or hold-release right, and never automatically clears a hold.
- The human confirmed **“Keep indefinitely (recommended)”** for completed kit photos, checklists, reviewer decisions and corrections, including retired kits. Retain them indefinitely without automatic expiry or deletion of original history. These policies are recorded in [Ticket 20](../tickets/vehicle-and-assets/20-valuable-kit-review-decisions.md); this documentation records policy without software acceptance.
- The human confirmed **“Only Avishka or the account owner (recommended)”** for resetting passwords, disabling or deleting Avishka’s and designated reviewers’ protected accounts. Restrict those operations to Avishka or the verified owner of the target protected account. Ordinary signed-in staff management of other accounts is unchanged; no global administrator policy is introduced. This narrow exception prevents account-management/password-reset bypass of reviewer appointment, exception approval and hold-release permissions.
- Trusted reviewer authority binds to verified provider issuer plus immutable subject, never user_metadata, display names, isAdmin flags, adminEmails or name/email recreation. Fail closed if the trusted runtime principal is not configured. The coordinator’s private configuration confirmation records exactly one existing live account matched through GET-only lookup, with issuer/subject retained outside the repository. Production identity must never be used for automated tests; future implementation uses uniquely owned real disposable account/issuer/subject fixtures. All seven policy answers and identity confirmation are recorded: Ticket 20 is decision-complete locally, Ticket 21 is ready with implementation criteria unchecked, and the local count across lanes is 18/33. Checked root remains 17/33 pending coordinator integration. No production account, role or configuration is changed by this documentation.

### Architecture and engineering proposals

These proposals make the confirmed behaviour implementable; they are not claims that a platform, schema or permission setup has already been approved or built.

- Reuse the existing desktop main/preload/renderer boundary. Renderer operations continue through the typed desktop API; renderer code receives neither database connections nor privileged credentials. Shared cross-process domain types remain in the shared contract. Extend all IPC surfaces together when adding an operation.
- Establish an authenticated server boundary for operations needed by mobile and the reminder worker. Keep database and privileged identity/storage credentials on trusted infrastructure; desktop and phone distributions contain public client configuration only. The exact service and hosting design remains to be selected.
- Serve the phone website over HTTPS and handle browser camera permission and lifecycle explicitly. Use a decoder strategy that works in the supported phone browsers; do not rely solely on the browser-native BarcodeDetector API. Keep browser UI-to-service contracts independent of Electron-only APIs. Camera and decoder support must be verified on actual target phones.
- Place assignment, return, transfer, condition, review and deadline rules behind complete application operations. Desktop IPC, mobile requests and existing import/closeout workflows must use equivalent rules. Enforce identity and designated-staff permissions at the trusted boundary, not just through hidden buttons.
- Existing general account management permits any signed-in user, with the confirmed narrow exception that only Avishka or the verified target account owner may reset passwords, disable or delete protected Avishka/reviewer accounts. Other-account management is unchanged. Kit reviewer appointment/removal belongs only to Avishka; trusted issuer/immutable subject is privately confirmed and must be enforced at the trusted boundary. Reasoned check corrections remain available to any verified signed-in staff member without granting reviewer powers. Renewal permissions remain a separate setup decision.
- Add persistent records for Vehicles, Project Stays/movements, vehicle readings, Maintenance Bills and attachments, Insurance Policies/deadlines, reminder settings and delivery outcomes, valuable-unit designation, checklist definitions, completed Condition Checks, Evidence Snapshots, corrections and Review Holds. Link records to their asset/vehicle, projects, event dates and entry actors as appropriate. Resolve the open historical and designation rules before finalising the schema.
- Route every assignment-changing path through a transaction that keeps current assignment and movement history consistent. This includes unit creation/editing, bulk moves, imports and project closeouts. Never derive complete historical usage solely from the present partial transfer log.
- Prevent concurrent moves or repeated requests from creating two current assignments or duplicate history. A stale source project must be rechecked when saving. A retry must not produce a second logical completed move or duplicate reminder. The exact request and delivery idempotency mechanism is an implementation choice.
- Preserve completed evidence independently of the editable current gallery. Cleanup of a gallery or unit must not delete an object still needed by an Evidence Snapshot. Export handovers using their recorded units/evidence, even after the units leave the source project.
- Maintain append-only, versioned PostgreSQL migrations, respecting historical migrations already present. Do not ship new columns by silently rewriting the startup schema or previously released migrations. Exercise upgrades against a disposable environment first.
- Keep transfer-history search distinct from exact identity resolution during scanning. Repair the existing ignored serial filter as a shared-contract/backend change. The current local transfer-search UI is useful prior work, not proof that backend serial filtering is correct.
- Generate labels through the existing desktop export/print conventions without introducing the banned native save dialog. Printer dimensions, supported scanner input and code formats need actual hardware confirmation.
- Track reminder delivery outcomes so failed attempts and completed sends can be distinguished. The delivery provider, retries, overdue anchor, catch-up after downtime and behaviour after deadline edits require explicit implementation decisions before sending real mail.

### Behaviour that needs a decision before implementation

- Q21 unknown-code handling requires the client/team answer. Carry the skip-and-continue behaviour only as a provisional branch; mobile asset registration is not part of the confirmed scope.

## Testing Decisions

The user requested **more end-to-end testing, TDD and mutation testing**. The [testing strategy](testing-strategy.md) is authoritative for execution and evidence; all three are required during implementation, not represented as already completed here.

- Prefer complete user journeys through the desktop and mobile surfaces, including the actual IPC or service boundary, authentication, application operation and disposable persistence. Verify outcomes through the public interface. Use application-operation checks for worker scheduling, failure paths and boundary cases that are impractical to drive through a screen.
- Use one failing behaviour test followed by the smallest working implementation per vertical slice. Do not write a bulk suite for imagined interfaces before beginning implementation.
- Mutate the code implementing project-day arithmetic, VAT-inclusive totals, deadline selection/schedules, designated permissions, holds, evidence preservation and duplicate/concurrent saves. Require each in-scope mutant to be killed or explained with a reviewed equivalent/unreachable justification. A numeric score target and runner still need selection; coverage percentage alone is not proof.
- Existing repository-flow integration checks, authentication/storage/export surface checks and generated-workbook parser checks provide prior art. They are not a complete end-to-end harness. Some scripts mutate the configured database or Storage; isolate test credentials and reject production targets before any destructive setup or upload.
- Control time and external mail/storage failures at their public boundaries for deterministic checks; do not mock internal repositories, private helpers or entire successful application flows. Add a separate controlled real-provider smoke check before rollout, with dedicated test recipients and objects.

Acceptance examples to implement as vertical slices:

| Scenario | Observable result |
| --- | --- |
| A vehicle arrives Monday and leaves Tuesday; another stay ends on its arrival date | History shows 1 day and 0 days respectively; entry times remain separate from event dates. |
| A vehicle is moved after earlier stays were recorded | Current project changes; previous stays and odometer readings remain visible from the vehicle and relevant projects. |
| Two VAT-inclusive bills of SEK 1,250 and SEK 750 are recorded for the same year | Vehicle maintenance total is SEK 2,000 including VAT; insurance remains separate; bills remain vehicle-owned. |
| A bill occurs during an unambiguous historical stay | It appears in that project's vehicle context and the complete vehicle history, without double counting in vehicle totals. |
| A bill's maintenance date matches historical stays at two projects on a same-day move | Staff explicitly select the matching historical stay; the bill appears in that stay's project context, remains vehicle-owned and counts once in vehicle totals. |
| Staff correct an incorrectly entered maintenance bill | The existing bill is edited with a required reason; full audit history retains original/prior values with the verified actor and Entry Time. The bill remains vehicle-owned, VAT-inclusive and counted once, separately from insurance. |
| A vehicle returns to a project for another stay | Maintenance bills are grouped by each separate Project Stay with a combined VAT-inclusive maintenance total across those stays; insurance remains separate and vehicle totals count each bill once. |
| A later stay correction or void invalidates a bill's selected stay/date match | Project context is unresolved until staff explicitly reselect a valid matching stay through an audited change retaining previous selection/history. No silent reallocation or resolved invalid link; vehicle ownership, invoice facts and one-time vehicle totals remain. |
| A valuable kit is sent without its required overview photo or an answer/check status for every expected component | Without an explicit reasoned reviewer-approved exception, the move does not complete or display success. An approved exception records reason, verified actor and Entry Time while preserving exactly what is missing/incomplete; it never fabricates a complete check. |
| A valuable kit returns with a missing component | The return is recorded; the unit is held; attempts to reassign it are refused until an authorised reviewer clears the hold. |
| Required return evidence is incomplete or an exception is approved | Record the physical return with a Review Hold and explicit missing/incomplete evidence; exception approval does not clear the hold or permit reassignment. |
| Avishka or a designated reviewer accepts a returned kit as-is | An explicit audited release records reason, condition, verified actor and Entry Time; original return evidence remains accessible. No automatic clearance occurs. |
| A verified signed-in staff member corrects a completed kit check | A required reason and trusted actor/Entry Time accompany an appended correction; originals and all prior versions remain. Correction grants no reviewer powers and never automatically clears a hold. |
| A completed handover's gallery or checklist is later edited | Original evidence remains accessible in history and the completed-handover export. |
| A kit is retired | Completed photos, checklists, reviewer decisions and corrections remain indefinitely; retirement triggers no automatic expiry or original-history deletion. |
| Ordinary staff attempt to reset, disable or delete a protected Avishka/reviewer account | Deny unless the actor is Avishka or the verified owner of that target account; other-account management stays unchanged. |
| A name/email is recreated or user-editable metadata claims reviewer status | No reviewer authority is granted; authorization requires verified issuer plus immutable subject and fails closed without trusted configuration. |
| A worker scans a unit held by another project | The current project is shown; cancellation leaves it unchanged; confirmation with required evidence creates one transfer. |
| A save fails or the same completion request is retried | Failure is visible, no false success appears, and a retry does not create duplicate completed movements. |
| A printed QR label is decoded on a supported phone or desktop scanner | It resolves the existing Serial/ID; readable text matches that identity. |
| All desktop apps are closed and an insurance/inspection reminder becomes due | The hosted process sends to the correct configured recipients according to the stored deadline and schedule. |
| A renewal/inspection is outstanding, then completion and the next deadline are saved | Weekly overdue reminders continue while outstanding; the old deadline stops generating mail after completion. |
| An anonymous caller or an undesignated staff member requests a protected action | The trusted boundary rejects the request without committing the action or exposing protected data. |
| Serial search and project filter are combined | The returned units/history match both criteria, rather than ignoring the serial. |

Exact unknown-code acceptance remains blocked on Q21. Add tests for its confirmed answer when the client supplies it.

## Out of Scope

- Assigning vehicles to drivers, driver rosters, live GPS tracking or telematics.
- Financial payback, daily hire rates, purchase-cost recovery and unagreed additional expense categories.
- Project ownership of vehicle bills or an assumed insurance-cost allocation across projects.
- Automatic legal inspection-date calculation from vehicle age.
- Offline scanning/synchronisation, handheld-to-phone scanner connections, and quantity-entry scanning or automatic identifiers for all quantity-only equipment.
- Separate native iOS/Android app packages and mandatory app-store distribution for this scanning phase.
- Mobile registration of unknown assets unless Q21 is explicitly resolved in favour of adding it.
- Mandatory individual photographs of every kit component.
- Replacing all existing inventory, import or export workflows, or declaring historical gaps complete without evidence.
- Selecting a paid database plan, buying scanners/printers, deploying services or sending real reminder emails merely by accepting this specification.

## Further Notes

All 30 interview questions have recorded answers; Q21 is the sole provisional interview choice. It must be raised with the client/team before unknown-code behaviour is finalised. Other open items below concern setup and implementation and do not erase the confirmed product scope.

| Area | Still needed |
| --- | --- |
| Vehicle setup | Initial vehicle/history import. Maintenance monetary entries are SEK only; ambiguous same-day bill context uses staff selection of a matching historical Project Stay; maintenance-bill edits require a reason and full audit history retaining original/prior values; repeat-visit bills are grouped by separate stays with a combined project total. Invalidated stay/date context becomes unresolved and requires explicit audited reselection retaining previous selection/history. Tickets 11 and 16 are decision-complete; the remaining initial setup item does not reopen their decisions. |
| Scanning | Web framework/hosting, tested phone browsers, camera permission/decoder compatibility, scanner model and connection, barcode formats, label size/printer, repeated/retired code messaging, and the return/onward-handover scanning interaction. |
| Condition review | Ticket 20 is decision-complete: seven confirmed policies plus the coordinator’s private configuration confirmation of 6 November 2026. No remaining Ticket 20 decision blockers; implementation and checked coordinator integration are separate, with no raw identity published. |
| Reminders | Sender and Outlook integration, Finance/Avishka recipient addresses, staff designation, settings permissions, completion/history workflow, retry and duplicate rules, overdue anchor and downtime catch-up. |
| Delivery | Private service boundary, database exposure/grants, migration rollout, staging/test credentials, end-to-end tools and device coverage, mutation runner and agreed score/reporting policy. |

The source meeting, insurance screenshot and interview are linked from the [specification index](README.md). The existing review did not have this specification when it assessed the code. Treat its findings as starting conditions, not as a verdict on implementation of these new requirements.

Follow-up on 4 November 2026: the user preferred a website for phone scanning to avoid maintaining separate native packages. This refines delivery of the existing scanning scope; Q21 remains pending. Browser implementation references: [camera permission and secure contexts](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) and [BarcodeDetector availability](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector).
