# 11: Confirm movement dates, mileage and assignment-person rules

**Status:** Open — movement decisions confirmed on 5 November 2026; legacy unknown-date presentation remains unanswered.
**Type:** Client/setup decision.
**Proposed triage:** needs-info; blocking edges determine whether work may start.
**Coverage:** User stories 9, 10, 11, 12; Interview Q10, Q24.

## What to build

Record the remaining movement-entry decisions so historical stays and handovers can be implemented consistently.

## Confirmed partial decision — 5 November 2026

The human answered: **“Europe/Stockholm for everyone”** when asked which timezone should define today for ongoing vehicle/equipment Project Days.

Use the current civil date in `Europe/Stockholm` globally for those counts, independent of the device's timezone or locale. This decision does not reinterpret stored Event Dates or audit/Entry Time timestamps, and it does not select a reminder timezone or overdue anchor.

The human also answered: **“Kilometres (km) for every vehicle”** when asked which unit staff should use for the displayed odometer reading at vehicle handovers. Use kilometres globally, with no per-vehicle unit choice or assumed miles conversion. Record the displayed kilometre value; no miles conversion or automatic distance calculation is required.

The human selected the substantive choice: **“Allow it with a required reason and audit history”** for a lower displayed odometer reading after correction, meter change or rollover. The “recommended” text was only a UI label. Preserve the actual entered kilometre reading and its audit history; do not infer automatic rollover arithmetic, rescale values or introduce rounding. The confirmed reason-and-audit rule covers correction, meter change and rollover; no extra precision or arithmetic decision blocks this scope.

The human answered: **“Choose an account or enter a name”** for Assigned By on vehicle/equipment handovers. Allow an existing staff account or an entered person's name for the responsible person. Keep the authenticated entry actor separate: someone recording a past event may differ from the responsible person. Assigned By is not a driver, and this choice does not create accounts or allow authorization impersonation. Upcoming movement work consumes this decision; it does not change the legacy Ticket 07 handover fields.

For a backdated move overlapping recorded Project Stays, the human selected the substantive policy: **“Require an audited correction before saving the conflicting move”**. The “recommended” text was only a UI label. Past Event Dates are already allowed, but the conflicting move cannot be saved until an audited correction resolves its overlap. Do not silently adjust other stays or accept conflicting overlap as valid history. “Audited” does not imply special administrator approval. This decision does not retrofit new movement rules into the Ticket 07 transport migration.

For multiple vehicle/equipment moves on the same date, the human selected the substantive choice: **“Explicit event order, separate from entry time”**. The “recommended” text was only a UI label. Store the explicit event sequence independently of the entry timestamp; do not derive or require an actual handover time of day from Entry Time. A same-day Project Stay still counts as zero days.

The human also confirmed that repeated visits remain **separate Project Stays**, with **total days at each Project** shown alongside those stays. Do not collapse the individual visits into one continuous stay.

This ticket remains **open** for presentation of legacy assignments with unknown dates. Ticket 15 remains blocked on that remaining decision. No additional precision, arithmetic, approval or timeline blockers are inferred from the confirmed answers. These decisions are documentation for upcoming movement work, without changing Ticket 07 transport behavior.

## Acceptance criteria

- [x] Today's date for ongoing Project Days uses Europe/Stockholm globally; past Event Dates remain allowed. A backdated move overlapping recorded Project Stays requires an audited correction before saving the conflicting move, with no silent adjustment or accepted overlapping history.
- [x] Multiple moves on the same date have explicit event order separate from Entry Time; no actual time-of-day requirement is inferred. Repeated visits remain separate stays with total days at each Project.
- [x] Odometer units are kilometres (km) for every vehicle. Lower displayed readings after correction, meter change or rollover are allowed with a required reason and audit history, preserving the actual entered value. No automatic distance/rollover arithmetic or precision interview is required.
- [x] Assigned By allows an existing staff account or entered person's name, separate from the authenticated entry actor when entering a past event. This is the responsible person, not a driver; no account creation or authorization impersonation is implied.
- [ ] Specify the presentation of legacy assignments without known dates; do not invent start dates or claim unknown history is complete.
- [x] Preserve the confirmed Monday-to-Tuesday = 1, same-day = 0 rule, separate Event Date/Entry Time and project—not driver—assignment.
- [ ] Reconcile the answers into the specification; record unanswered items instead of closing this decision ticket.

## Blocked by

None (can start immediately; decision tickets require the client/setup answer).
