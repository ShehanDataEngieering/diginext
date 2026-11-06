# Diginext Inventory Management

Diginext tracks physical equipment and vehicles across project sites. This vocabulary covers the existing inventory and the agreed extensions; it does not imply that every capability is implemented.

## Language

### Inventory and locations

**Item**: An equipment type, such as Body Harness, shared by its physical units.
_Avoid_: Asset when referring to an equipment type.

**Item Unit**: One physical instance of an Item, with its own identity, condition and current project assignment; some existing units have no individual Serial/ID.
_Avoid_: Item when referring to one physical unit.

**Serial/ID**: The existing visible identifier of an individually identified Item Unit, such as DG001; a QR code or barcode represents this same identifier.
_Avoid_: Scan ID as a separate identity.

**Quantity-only Item**: Equipment managed by a count without individual Serial/IDs, remaining in the manual desktop workflow for the first scanning release.

**Project**: The construction or field site to which equipment and vehicles are assigned.
_Avoid_: Driver as the destination of a vehicle assignment.

**Vehicle**: A registered vehicle with its own details, project assignments, maintenance bills, insurance and inspection deadline.

**Valuable Item Unit**: An individual Item Unit that staff have marked for additional project-day tracking and condition checks.
_Avoid_: Valuable category, because the designation belongs to the unit rather than its Item type or category.

### Movement and history

**Assignment**: The placement of one Item Unit or Vehicle at a Project.

**Project Stay**: The period between arrival at a Project and departure from it, or the current date while the assignment continues. Repeated visits remain separate stays, with total days shown at each Project. Past Event Dates are allowed; a backdated move overlapping recorded stays requires an audited correction before the conflicting move is saved, without silent adjustment or accepting the overlap as valid history. This does not imply special administrator approval.

**Project Days**: The calendar-date difference across a Project Stay: Monday to Tuesday is one day and a same-day stay is zero days. Ongoing vehicle/equipment stays end on the current civil date in `Europe/Stockholm` globally, regardless of device timezone/locale; stored Event Dates and audit/Entry Time timestamps are not reinterpreted.
For a legacy assignment without a reliable start date, show “Start date unknown” and unknown days. Never invent its date or count its duration as zero. Project totals sum known stays and are labelled incomplete when affected by an unknown stay; separate repeated visits remain visible.
_Avoid_: Payback when referring to usage days; financial recovery is outside the agreed scope.

**Handover**: The recorded passing of equipment or a vehicle into or out of a Project, with its actual event date and the applicable condition or mileage details.

**Transfer**: A movement from one Project to another.

**Return**: The physical receipt of equipment or a vehicle back from a Project; equipment can be returned with an unresolved condition issue.

**Event Date**: The actual date of a handover or movement, which may precede the date staff record it.

**Event Order**: The explicit sequence of vehicle/equipment moves on the same Event Date, separate from Entry Time. It does not derive or require an actual handover time of day from the entry timestamp; same-day stays remain zero days.

**Entry Time**: The time the record was entered, kept separately from its Event Date.

**Assigned By**: The person responsible for a vehicle/equipment assignment, chosen from an existing staff account or entered as a person's name. This is not a driver. The authenticated entry actor remains separate and may differ when a past event is recorded later; choosing the responsible person neither creates an account nor impersonates its authorization.

**Displayed Mileage**: The odometer reading shown by the vehicle at a handover or return, recorded in kilometres (km) for every vehicle. No per-vehicle unit choice or assumed miles conversion is introduced; a lower reading is allowed with a required reason and audit history, preserving the actual entered kilometre value. The reason-and-audit rule covers correction, meter change and rollover. No automatic rollover/distance arithmetic, rescaling, rounding or financial payback calculation is required.
_Avoid_: Estimated mileage when describing a captured reading.

### Condition and review

**Condition Check**: The recorded assessment of equipment and its included parts at a handover or return.

**Parts Checklist**: The list of components expected with a valuable kit and the recorded presence or condition of those components at a check. Avishka and designated reviewers define/update the list. Desktop and phone outgoing, return and transfer checks require a recorded answer/check status for every expected component, alongside at least one clear kit-and-parts overview photo. Extra photos are optional; individual component photos are unnecessary. Incomplete required evidence needs an explicit reviewer-approved exception with a reason, verified actor and Entry Time; missing/incomplete evidence stays explicit rather than being marked complete.

**Evidence Snapshot**: The original photos and checklist recorded for a completed handover, preserved separately from later edits and corrections. Completed kit photos, checklists, reviewer decisions and corrections are retained indefinitely, including after kit retirement, without automatic expiry or deletion of original history.

**Review Hold**: A restriction placed on a returned unit with missing/damaged parts or incomplete required evidence. The physical return is recorded and reassignment is blocked until Avishka or a designated reviewer explicitly releases the hold through an audited decision. Release may follow restored completeness/usability or acceptance as-is with a recorded reason and condition; retain the verified decision actor, Entry Time and original return evidence. Exception approval, new evidence, checklist edits and corrections never automatically clear it.

**Designated Reviewer**: A member of staff appointed/removed only by Avishka, authorised alongside Avishka to define/update kit component lists, approve reasoned incomplete-evidence exceptions and explicitly clear Review Holds. Ordinary account management grants none of these capabilities. Trusted authority binds to verified provider issuer plus immutable subject and fails closed without a configured trusted principal. General management, name/email recreation, user_metadata, display names, isAdmin flags and adminEmails grant no authority. Avishka's existing live identity is confirmed by the coordinator's private configuration confirmation of 6 November 2026; no raw identity, private path/value or identity hash is published. See [Ticket 20's exact decision record](docs/tickets/vehicle-and-assets/20-valuable-kit-review-decisions.md).

**Condition Check Correction**: A reasoned append to a completed valuable-kit check by any verified signed-in staff member, retaining original photos/checklist answers, all prior versions and the trusted actor/Entry Time. This permission grants no reviewer appointment, exception approval or hold-release right; a correction never automatically clears a hold. The seven kit-policy answers and private identity confirmation were recorded on 6 November 2026; Ticket 20 is decision-complete, with no software acceptance implied.

**Protected Reviewer Account**: Avishka’s or a designated reviewer’s account. Only Avishka or the verified owner of that target account may reset its password, disable it or delete it. Ordinary account management for other accounts is unchanged. This narrow lifecycle exception prevents general account-management access from bypassing reviewer permissions. Production identity is private configuration, never an automated-test fixture; future checks use uniquely owned disposable issuer/subject/account fixtures.

### Vehicle costs and deadlines

**Maintenance Bill**: A vehicle-owned record of maintenance work, its date, description and invoice-total amount including VAT, optionally accompanied by the original photo or PDF bill. Its maintenance-entry currency is SEK, normalized from the human's exact answer “Sek” on 6 November 2026.
The human additionally confirmed “SEK entries only (recommended)” on 6 November 2026. Maintenance monetary entries use SEK only. No foreign-currency entry, separate foreign-currency totals or automatic conversion feature is introduced. The entry-currency rule does not ban an original attachment solely because its document mentions another currency or introduce invoice parsing/conversion.
For a maintenance date ambiguous across same-day moves, staff explicitly select one of the vehicle's matching historical Project Stays for context, following the human's exact answer “Staff choose the matching stay (recommended)” on 6 November 2026. Do not silently choose today's project, the first or last matching stay, or attribute the bill to both projects; the vehicle owns the bill and vehicle totals count it once.
_Avoid_: Project bill, because a Project supplies historical context rather than owning the bill.

**Maintenance Bill Correction**: An edit to an existing Maintenance Bill with a required correction reason and full audit history retaining the original and all prior values, following existing verified actor and Entry Time audit conventions. The human confirmed “Edit it with a required reason and full audit history (recommended)” on 6 November 2026. The bill remains vehicle-owned, VAT-inclusive and counted once, separately from insurance.

**Bill Project Context**: A Maintenance Bill's historical Project Stay context, linked by the maintenance date and the selected matching stay. On 6 November 2026 the human confirmed “Mark unresolved and require audited reselection (recommended)”: a later stay correction or void invalidating the selected stay/date match makes this context unresolved. Staff explicitly reselect a valid matching stay through an audited change retaining previous selection/change history under existing verified actor and Entry Time conventions. No silent automatic reallocation or invalid link treated as resolved; the vehicle retains the bill and its maintenance total counts it once. Context validity/reselection does not rewrite invoice facts or existing movement-correction rules.

**Maintenance Total**: The sum of VAT-inclusive Maintenance Bill amounts for the stated vehicle and period, separate from insurance premiums.
For repeat visits to the same project, maintenance bills are grouped by each separate historical Project Stay with a combined project total across those stays. The human confirmed “Separate stays, plus a combined project total (recommended)” on 6 November 2026. Bills remain vehicle-owned; per-stay/project-context appearances do not duplicate the vehicle total, which counts each bill once. This presentation preserves the already-confirmed separate stays and Project Days arithmetic.

**Insurance Policy**: A vehicle's insurance company, policy number, coverage dates and premium.

**Inspection Deadline**: The official next inspection date entered by authorised staff for a Vehicle.
_Avoid_: Annual inspection date inferred only from vehicle age.

**Reminder Maintainer**: Avishka or staff she explicitly appoints to maintain insurance renewals, Inspection Deadlines, reminder schedules and recipient settings. Only Avishka appoints/removes this capability, separately from Designated Reviewer status and ordinary account management; neither automatically grants reminder maintenance, and reminder appointment grants no kit reviewer powers. The exact human answer on 6 November 2026 was “Avishka and staff she explicitly appoints (recommended)”. Trusted authority uses verified issuer plus immutable subject and fails closed if unconfigured, never names, user_metadata, display names, admin flags or email recreation. Avishka's existing identity is already privately confirmed in Ticket 20; it is not confirmation of reminder recipient addresses or an automated-test fixture.

**Protected Reminder Maintainer Account**: An appointed Reminder Maintainer's account, subject to the same narrow lifecycle protection as Avishka/reviewer accounts following “Yes, apply the same protection (recommended)” on 6 November 2026. Only Avishka or the verified owner of the target protected account may reset its password, disable it or delete it; ordinary-account management for other accounts remains unchanged.

**Reminder Daily Check**: The hosted check at Europe/Stockholm civil 08:00 every day, including DST, following the independently confirmed “Europe/Stockholm at 08:00 daily” on 6 November 2026. It is not inferred from Project Days or fixed to UTC08:00. [Ticket 29](docs/tickets/vehicle-and-assets/29-reminder-setup-and-authority.md) stays OPEN for the remaining sender/integration setup, private recipient provisioning and actual chosen-provider delivery qualification; this term implies no implemented worker or mail authorization.

**Advance Reminder**: An email sent before a stored insurance expiry or Inspection Deadline according to that vehicle's reminder schedule.

**Overdue Reminder**: An email first scheduled for deadline +1 civil day, then every 7 civil days (deadline +1, +8, +15, and so on), at Europe/Stockholm civil 08:00 including DST, until authorized completion and the next deadline are recorded. The exact fourth human answer on 6 November 2026 was “First day after the deadline, then every 7 days (recommended)”. Missed-run/deadline-edit catch-up follows the separately confirmed Catch-up Reminder rule; nominal slots remain independent, with no last-send-based rephasing or exact-once provider guarantee inferred.

**Catch-up Reminder**: One most urgent currently relevant reminder per outstanding deadline after missed runs or a deadline edit, following the fifth human answer on 6 November 2026: “Send one most urgent currently relevant reminder; no backlog burst (recommended)”. Re-evaluate the current effective deadline/state; send no backlog burst or obsolete old-deadline notices. Keep the nominal Stockholm 08:00 overdue slots independently confirmed. This does not select last-send-based rephasing or guarantee exactly one provider delivery; confirmed failures retry automatically, while uncertain attempts follow the separate Uncertain Reminder Attempt rule in Ticket 29.

**Uncertain Reminder Attempt**: A provider request whose acceptance is unknown, such as a timeout after possible acceptance. The sixth actual human answer on 6 November 2026 was “Retry confirmed failures; hold uncertain outcomes for Avishka/appointed-staff review (recommended)”. Automatically retry confirmed failures. Hold an uncertain provider attempt for review by Avishka or staff she explicitly appointed as Reminder Maintainers; do not automatically resend that uncertain attempt. Kit reviewer status alone grants no reminder-outcome review authority. This is not an exactly-once provider guarantee, and no retry count, backoff default or last-send-based rephasing is confirmed by this answer. Sender/integration availability is “Neither is set up yet”; private recipient provisioning and actual chosen-provider delivery qualification remain open, so Ticket 29 is not complete.

**Renewal/Inspection Completion**: An authorized completion date recorded together with the new insurance expiry or manually entered official inspection deadline; neither date alone completes the workflow. It retains full prior completion/deadline history and requires a reason and preserved audit history for corrections, following the human's exact answer “Yes—require both dates, full history and correction reasons (recommended)” on 6 November 2026.
