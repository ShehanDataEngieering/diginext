# 16: Confirm maintenance currency and date-based project context

**Status:** Open — maintenance currency and ambiguous same-day context confirmed; remaining decisions unanswered (6 November 2026).
**Type:** Client/setup decision.
**Proposed triage:** needs-info; blocking edges determine whether work may start.
**Coverage:** User stories 13, 14, 17, 18, 19; Interview Q12, Q30.

## What to build

Resolve the remaining cost-entry and same-day attribution choices without changing vehicle ownership of maintenance bills.

## Confirmed partial decisions

On 6 November 2026 the human answered the question “Which currency should staff use for vehicle maintenance bills—for example SEK, DKK or EUR?” with exactly **“Sek”**. Normalize this confirmed maintenance-entry currency to **SEK**.

On 6 November 2026 the human answered the question “If a maintenance bill’s date matches a day when the vehicle moved between projects, how should its project context be resolved?” with exactly **“Staff choose the matching stay (recommended)”**. Staff explicitly select one of the vehicle's matching historical Project Stays when the maintenance date is ambiguous across same-day moves. Do not silently choose today's project, the first or last matching stay, or attribute the bill to both projects. This choice resolves historical context: the vehicle still owns the bill and vehicle totals count it once.

This answer does not specify a requirement to block bill creation until context is selected, or imply arbitrary nonmatching projects, extra authorization, exact time-of-day input, financial allocation or currency conversion.

Foreign-currency conversion/mixed-currency handling, repeat-visit bill presentation and maintenance/history correction policies remain unanswered. Ticket 16 remains open; dependent Tickets 17 and 19 remain blocked until their required remaining answers exist. This documentation records partial decisions, not software acceptance.

## Acceptance criteria

- [ ] Confirm the currency used for maintenance entries and how any mixed-currency display should be handled without silently combining values. **Partial:** currency confirmed as SEK on 6 November 2026; mixed-currency handling remains unanswered.
- [x] Decide how a maintenance date on an ambiguous same-day handover is presented or resolved; do not silently attribute the cost to two projects. **Confirmed on 6 November 2026:** staff explicitly select the matching historical Project Stay; the vehicle owns the bill and vehicle totals count it once.
- [ ] Confirm the expected view across repeat visits to the same project and the treatment of maintenance/history corrections.
- [ ] Keep invoice totals including VAT, vehicle-owned bills, separate insurance totals and date/history-derived project context.
- [ ] Do not add insurance allocation, daily hire, payback calculations or extra expense categories as defaults.
- [ ] Reconcile confirmed answers into the specification before dependent cost behaviour is treated as settled.

## Blocked by

None (can start immediately; decision tickets require the client/setup answer).
