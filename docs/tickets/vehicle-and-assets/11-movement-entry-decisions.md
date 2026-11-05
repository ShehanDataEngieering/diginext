# 11: Confirm movement dates, mileage and assignment-person rules

**Status:** Open — partial movement decisions confirmed on 5 November 2026; remaining movement decisions unanswered.
**Type:** Client/setup decision.
**Proposed triage:** needs-info; blocking edges determine whether work may start.
**Coverage:** User stories 9, 10, 11, 12; Interview Q10, Q24.

## What to build

Record the remaining movement-entry decisions so historical stays and handovers can be implemented consistently.

## Confirmed partial decision — 5 November 2026

The human answered: **“Europe/Stockholm for everyone”** when asked which timezone should define today for ongoing vehicle/equipment Project Days.

Use the current civil date in `Europe/Stockholm` globally for those counts, independent of the device's timezone or locale. This decision does not reinterpret stored Event Dates or audit/Entry Time timestamps, and it does not select a reminder timezone or overdue anchor.

The human also answered: **“Kilometres (km) for every vehicle”** when asked which unit staff should use for the displayed odometer reading at vehicle handovers. Use kilometres globally, with no per-vehicle unit choice or assumed miles conversion. Decimal precision and detailed correction/rollover mechanics remain undecided.

The human selected the substantive choice: **“Allow it with a required reason and audit history”** for a lower displayed odometer reading after correction, meter change or rollover. The “recommended” text was only a UI label. Preserve the actual entered kilometre reading and its audit history; do not infer automatic rollover arithmetic, rescale values or choose decimal precision.

This ticket remains **open**. Still unanswered: backdated timeline validation, overlap/same-day ordering, repeated visits and corrections; odometer decimal precision and detailed correction/meter-change/rollover mechanics beyond the confirmed reason-and-audit rule; Assigned By as a name versus account; and presentation of unknown legacy dates. Ticket 15 remains blocked until its actual movement blockers close. No additional movement rules are inferred from the timezone answer.

## Acceptance criteria

- [ ] Confirm the calendar time zone for today's date, backdated timeline validation, overlapping/same-day movements, repeated visits and historical corrections.
- [ ] Odometer units confirmed as kilometres (km) for every vehicle; lower readings require a reason and audit history; detailed correction/rollover mechanics and decimal precision remain open.
- [ ] Confirm whether Assigned By is entered as a person's name or linked to an account, and distinguish it from the authenticated entry actor when entering a past event.
- [ ] Specify the presentation of legacy assignments without known dates; do not invent start dates or claim unknown history is complete.
- [ ] Preserve the confirmed Monday-to-Tuesday = 1, same-day = 0 rule, separate Event Date/Entry Time and project—not driver—assignment.
- [ ] Reconcile the answers into the specification; record unanswered items instead of closing this decision ticket.

## Blocked by

None (can start immediately; decision tickets require the client/setup answer).
