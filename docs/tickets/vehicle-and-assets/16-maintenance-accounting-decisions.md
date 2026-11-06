# 16: Confirm maintenance currency and date-based project context

**Status:** Decision-complete — all six maintenance-accounting answers reconciled on 6 November 2026. This records product decisions, not software acceptance.
**Type:** Client/setup decision.
**Proposed triage:** decision complete locally; no unanswered Ticket 16 criterion remains.
**Coverage:** User stories 13, 14, 17, 18, 19; Interview Q12, Q30.

## What to build

Record the confirmed cost-entry and date-based project-context choices without changing vehicle ownership of maintenance bills.

## Confirmed decisions — 6 November 2026

On 6 November 2026 the human answered the question “Which currency should staff use for vehicle maintenance bills—for example SEK, DKK or EUR?” with exactly **“Sek”**. Normalize this confirmed maintenance-entry currency to **SEK**.

On 6 November 2026 the human answered the question “Should the app support foreign-currency maintenance entries?” with exactly **“SEK entries only (recommended)”**. Maintenance monetary entries use SEK only. No foreign-currency entry, separate foreign-currency totals or automatic conversion feature is introduced. This resolves the currency/mixed-currency criterion. The entry-currency rule does not ban an original attachment solely because its document mentions another currency or introduce invoice parsing/conversion.

On 6 November 2026 the human answered the question “If a maintenance bill’s date matches a day when the vehicle moved between projects, how should its project context be resolved?” with exactly **“Staff choose the matching stay (recommended)”**. Staff explicitly select one of the vehicle's matching historical Project Stays when the maintenance date is ambiguous across same-day moves. Do not silently choose today's project, the first or last matching stay, or attribute the bill to both projects. This choice resolves historical context: the vehicle still owns the bill and vehicle totals count it once.

This answer does not specify a requirement to block bill creation until context is selected, or imply arbitrary nonmatching projects, extra authorization, exact time-of-day input, financial allocation or currency conversion.

On 6 November 2026 the human answered the question “If a maintenance bill was entered incorrectly, how should staff correct it?” with exactly **“Edit it with a required reason and full audit history (recommended)”**. Staff edit the existing maintenance bill with a required correction reason. Full audit history retains the original and all prior values, following the existing verified actor and Entry Time audit conventions. The vehicle continues owning the bill; amounts remain VAT-inclusive, insurance totals stay separate and each bill counts once.

This bill-edit decision does not authorize erasing the bill or its history, introduce credit-note/adjustment expense categories, require a void-and-replace workflow, or decide automatic reallocation after a Project Stay correction or foreign-currency conversion.

On 6 November 2026 the human answered the question “When a vehicle visits the same project more than once, how should its maintenance bills appear?” with exactly **“Separate stays, plus a combined project total (recommended)”**. Group maintenance bills by each separate historical Project Stay on repeat visits, with a combined project total across those stays. Bills remain vehicle-owned; per-stay and project-context appearances do not duplicate the vehicle total, which counts each bill once. Keep VAT-inclusive maintenance sums separate from insurance. This confirms bill presentation/context while preserving the already-confirmed separate Project Stays and Project Days arithmetic.

On 6 November 2026 the human answered the question “If a later correction to vehicle history makes a bill’s selected stay no longer match its date, what should happen to the bill’s project context?” with exactly **“Mark unresolved and require audited reselection (recommended)”**. When a later historical Project Stay correction or void invalidates the selected stay/date match, mark the bill's Project Stay context **unresolved**. Staff must explicitly reselect a valid matching stay through an audited change, retaining the previous selection and change history under the existing verified actor and Entry Time conventions. Do not silently reallocate the bill or treat the invalid link as resolved. The vehicle still owns the bill and its maintenance total counts the bill once. This concerns context validity/reselection, without rewriting invoice facts or the already-agreed movement-correction rules.

All six answers are recorded and reconciled into the specification, testing strategy and glossary. Ticket 16 is **decision-complete**, with no remaining decision blockers and no software acceptance claim. Completed Ticket 14 and decision-complete Ticket 16 satisfy Ticket 17's prerequisites; it is ready locally for implementation, with checked root integration/release owned by the coordinator. Ticket 19 remains blocked by Ticket 17. No further approval, precision, role, time-of-day or retention blocker is inferred.

## Acceptance criteria

- [x] Confirm the currency used for maintenance entries and how any mixed-currency display should be handled without silently combining values. **Confirmed on 6 November 2026:** SEK-only monetary entries; no foreign-currency entry, separate foreign-currency totals or automatic conversion feature.
- [x] Decide how a maintenance date on an ambiguous same-day handover is presented or resolved; do not silently attribute the cost to two projects. **Confirmed on 6 November 2026:** staff explicitly select the matching historical Project Stay; the vehicle owns the bill and vehicle totals count it once.
- [x] Confirm the expected view across repeat visits to the same project and the treatment of maintenance/history corrections. Maintenance-bill edits require a reason and full audit history retaining original/prior values. Repeat visits show separate stay bill groups plus a combined project total. A later stay correction/void invalidating selected context marks it unresolved and requires explicit audited reselection of a valid matching stay, retaining previous selection/change history.
- [x] Keep invoice totals including VAT, vehicle-owned bills, separate insurance totals and date/history-derived project context; vehicle maintenance totals count each bill once even while context is unresolved.
- [x] Do not add insurance allocation, daily hire, payback calculations or extra expense categories as defaults.
- [x] Reconcile all six confirmed answers into the specification, testing strategy and glossary. Decision completion does not claim implemented software acceptance.

## Blocked by

None — decision complete locally.
