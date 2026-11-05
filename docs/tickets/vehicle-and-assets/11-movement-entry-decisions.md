# 11: Confirm movement dates, mileage and assignment-person rules

**Status:** Decision complete — all movement-entry answers reconciled on 5 November 2026. This records product decisions, not software acceptance.
**Type:** Client/setup decision.
**Proposed triage:** decision complete locally; no unanswered Ticket 11 criterion remains.
**Coverage:** User stories 9, 10, 11, 12; Interview Q10, Q24.

## What to build

Record the confirmed movement-entry decisions so historical stays and handovers can be implemented consistently.

## Confirmed decisions — 5 November 2026

The human answered: **“Europe/Stockholm for everyone”** when asked which timezone should define today for ongoing vehicle/equipment Project Days.

Use the current civil date in `Europe/Stockholm` globally for those counts, independent of the device's timezone or locale. This decision does not reinterpret stored Event Dates or audit/Entry Time timestamps, and it does not select a reminder timezone or overdue anchor.

The human also answered: **“Kilometres (km) for every vehicle”** when asked which unit staff should use for the displayed odometer reading at vehicle handovers. Use kilometres globally, with no per-vehicle unit choice or assumed miles conversion. Record the displayed kilometre value; no miles conversion or automatic distance calculation is required.

The human selected the substantive choice: **“Allow it with a required reason and audit history”** for a lower displayed odometer reading after correction, meter change or rollover. The “recommended” text was only a UI label. Preserve the actual entered kilometre reading and its audit history; do not infer automatic rollover arithmetic, rescale values or introduce rounding. The confirmed reason-and-audit rule covers correction, meter change and rollover; no extra precision or arithmetic decision blocks this scope.

The human answered: **“Choose an account or enter a name”** for Assigned By on vehicle/equipment handovers. Allow an existing staff account or an entered person's name for the responsible person. Keep the authenticated entry actor separate: someone recording a past event may differ from the responsible person. Assigned By is not a driver, and this choice does not create accounts or allow authorization impersonation. Upcoming movement work consumes this decision; it does not change the legacy Ticket 07 handover fields.

For a backdated move overlapping recorded Project Stays, the human selected the substantive policy: **“Require an audited correction before saving the conflicting move”**. The “recommended” text was only a UI label. Past Event Dates are already allowed, but the conflicting move cannot be saved until an audited correction resolves its overlap. Do not silently adjust other stays or accept conflicting overlap as valid history. “Audited” does not imply special administrator approval. This decision does not retrofit new movement rules into the Ticket 07 transport migration.

For multiple vehicle/equipment moves on the same date, the human selected the substantive choice: **“Explicit event order, separate from entry time”**. The “recommended” text was only a UI label. Store the explicit event sequence independently of the entry timestamp; do not derive or require an actual handover time of day from Entry Time. A same-day Project Stay still counts as zero days.

The human also confirmed that repeated visits remain **separate Project Stays**, with **total days at each Project** shown alongside those stays. Do not collapse the individual visits into one continuous stay.

For existing assignments without a reliable start date, the human selected the substantive choice: **Show “Start date unknown” and unknown days; label totals from known stays as incomplete**. “Recommended” was only a UI label. Do not invent a start date or treat an unknown duration as zero. Sum the known stays for Project totals and visibly label those totals incomplete when affected by an unknown stay; keep individual repeated visits separate.

All Ticket 11 answers are now recorded and reconciled with the specification, testing strategy and glossary. This decision ticket is **complete**. Tickets 11 and 14 no longer block Ticket 15; vehicle assignment is next in priority after checked Ticket 07 completion, before Ticket 08. No additional precision, arithmetic, approval or timeline blockers are inferred. This is a documentation decision checkpoint, without implementing movement behavior or changing the Ticket 07 transport scope.

## Acceptance criteria

- [x] Today's date for ongoing Project Days uses Europe/Stockholm globally; past Event Dates remain allowed. A backdated move overlapping recorded Project Stays requires an audited correction before saving the conflicting move, with no silent adjustment or accepted overlapping history.
- [x] Multiple moves on the same date have explicit event order separate from Entry Time; no actual time-of-day requirement is inferred. Repeated visits remain separate stays with total days at each Project.
- [x] Odometer units are kilometres (km) for every vehicle. Lower displayed readings after correction, meter change or rollover are allowed with a required reason and audit history, preserving the actual entered value. No automatic distance/rollover arithmetic or precision interview is required.
- [x] Assigned By allows an existing staff account or entered person's name, separate from the authenticated entry actor when entering a past event. This is the responsible person, not a driver; no account creation or authorization impersonation is implied.
- [x] Show “Start date unknown” and unknown Project Days for legacy assignments without reliable dates. Totals sum known stays and are visibly incomplete when affected by an unknown stay; never invent dates or count unknown duration as zero.
- [x] Preserve the confirmed Monday-to-Tuesday = 1, same-day = 0 rule, separate Event Date/Entry Time and project—not driver—assignment.
- [x] Reconcile every confirmed answer into the specification, testing strategy and glossary. No unanswered Ticket 11 item remains; decision completion does not claim implemented software acceptance.

## Blocked by

None — decision complete locally.
