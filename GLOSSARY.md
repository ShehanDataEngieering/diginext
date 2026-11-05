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

**Project Stay**: The period between arrival at a Project and departure from it, or the current date while the assignment continues.

**Project Days**: The calendar-date difference across a Project Stay: Monday to Tuesday is one day and a same-day stay is zero days. Ongoing vehicle/equipment stays end on the current civil date in `Europe/Stockholm` globally, regardless of device timezone/locale; stored Event Dates and audit/Entry Time timestamps are not reinterpreted.
_Avoid_: Payback when referring to usage days; financial recovery is outside the agreed scope.

**Handover**: The recorded passing of equipment or a vehicle into or out of a Project, with its actual event date and the applicable condition or mileage details.

**Transfer**: A movement from one Project to another.

**Return**: The physical receipt of equipment or a vehicle back from a Project; equipment can be returned with an unresolved condition issue.

**Event Date**: The actual date of a handover or movement, which may precede the date staff record it.

**Entry Time**: The time the record was entered, kept separately from its Event Date.

**Assigned By**: The person responsible for an assignment, distinct from a vehicle's driver; the entry actor may differ when a past event is recorded later.

**Displayed Mileage**: The odometer reading shown by the vehicle at a handover or return, recorded in kilometres (km) for every vehicle. No per-vehicle unit choice or assumed miles conversion is introduced; a lower reading is allowed with a required reason and audit history, preserving the actual entered kilometre value. Do not infer automatic rollover arithmetic or rescaling; decimal precision and detailed correction/rollover mechanics remain undecided.
_Avoid_: Estimated mileage when describing a captured reading.

### Condition and review

**Condition Check**: The recorded assessment of equipment and its included parts at a handover or return.

**Parts Checklist**: The list of components expected with a valuable kit and the recorded presence or condition of those components at a check.

**Evidence Snapshot**: The original photos and checklist recorded for a completed handover, preserved separately from later edits and corrections.

**Review Hold**: A restriction placed on a returned unit with missing or damaged parts, preventing reassignment until an authorised reviewer clears it.

**Designated Reviewer**: A member of staff authorised, alongside Avishka, to clear a Review Hold.

### Vehicle costs and deadlines

**Maintenance Bill**: A vehicle-owned record of maintenance work, its date, description and invoice-total amount including VAT, optionally accompanied by the original photo or PDF bill.
_Avoid_: Project bill, because a Project supplies historical context rather than owning the bill.

**Maintenance Total**: The sum of VAT-inclusive Maintenance Bill amounts for the stated vehicle and period, separate from insurance premiums.

**Insurance Policy**: A vehicle's insurance company, policy number, coverage dates and premium.

**Inspection Deadline**: The official next inspection date entered by authorised staff for a Vehicle.
_Avoid_: Annual inspection date inferred only from vehicle age.

**Advance Reminder**: An email sent before a stored insurance expiry or Inspection Deadline according to that vehicle's reminder schedule.

**Overdue Reminder**: A weekly email that continues after an outstanding deadline until completion and the next deadline are recorded.
