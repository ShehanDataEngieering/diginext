# 16: Confirm maintenance currency and date-based project context

**Status:** Open — SEK-only maintenance entries, same-day context, bill-edit corrections and repeat-visit bill presentation confirmed; later stay-correction/void effects on bill context unanswered (6 November 2026).
**Type:** Client/setup decision.
**Proposed triage:** needs-info; blocking edges determine whether work may start.
**Coverage:** User stories 13, 14, 17, 18, 19; Interview Q12, Q30.

## What to build

Resolve the remaining cost-entry and same-day attribution choices without changing vehicle ownership of maintenance bills.

## Confirmed partial decisions

On 6 November 2026 the human answered the question “Which currency should staff use for vehicle maintenance bills—for example SEK, DKK or EUR?” with exactly **“Sek”**. Normalize this confirmed maintenance-entry currency to **SEK**.

On 6 November 2026 the human answered the question “Should the app support foreign-currency maintenance entries?” with exactly **“SEK entries only (recommended)”**. Maintenance monetary entries use SEK only. No foreign-currency entry, separate foreign-currency totals or automatic conversion feature is introduced. This resolves the currency/mixed-currency criterion. The entry-currency rule does not ban an original attachment solely because its document mentions another currency or introduce invoice parsing/conversion.

On 6 November 2026 the human answered the question “If a maintenance bill’s date matches a day when the vehicle moved between projects, how should its project context be resolved?” with exactly **“Staff choose the matching stay (recommended)”**. Staff explicitly select one of the vehicle's matching historical Project Stays when the maintenance date is ambiguous across same-day moves. Do not silently choose today's project, the first or last matching stay, or attribute the bill to both projects. This choice resolves historical context: the vehicle still owns the bill and vehicle totals count it once.

This answer does not specify a requirement to block bill creation until context is selected, or imply arbitrary nonmatching projects, extra authorization, exact time-of-day input, financial allocation or currency conversion.

On 6 November 2026 the human answered the question “If a maintenance bill was entered incorrectly, how should staff correct it?” with exactly **“Edit it with a required reason and full audit history (recommended)”**. Staff edit the existing maintenance bill with a required correction reason. Full audit history retains the original and all prior values, following the existing verified actor and Entry Time audit conventions. The vehicle continues owning the bill; amounts remain VAT-inclusive, insurance totals stay separate and each bill counts once.

This bill-edit decision does not authorize erasing the bill or its history, introduce credit-note/adjustment expense categories, require a void-and-replace workflow, or decide automatic reallocation after a Project Stay correction or foreign-currency conversion.

On 6 November 2026 the human answered the question “When a vehicle visits the same project more than once, how should its maintenance bills appear?” with exactly **“Separate stays, plus a combined project total (recommended)”**. Group maintenance bills by each separate historical Project Stay on repeat visits, with a combined project total across those stays. Bills remain vehicle-owned; per-stay and project-context appearances do not duplicate the vehicle total, which counts each bill once. Keep VAT-inclusive maintenance sums separate from insurance. This confirms bill presentation/context while preserving the already-confirmed separate Project Stays and Project Days arithmetic.

The effect of a later historical Project Stay correction/void invalidating a bill's selected context remains unanswered. Do not infer automatic reallocation or silently retain invalid attribution as settled policy. Ticket 16 remains open; dependent Tickets 17 and 19 remain blocked until their required remaining answer exists. This documentation records partial decisions, not software acceptance.

## Acceptance criteria

- [x] Confirm the currency used for maintenance entries and how any mixed-currency display should be handled without silently combining values. **Confirmed on 6 November 2026:** SEK-only monetary entries; no foreign-currency entry, separate foreign-currency totals or automatic conversion feature.
- [x] Decide how a maintenance date on an ambiguous same-day handover is presented or resolved; do not silently attribute the cost to two projects. **Confirmed on 6 November 2026:** staff explicitly select the matching historical Project Stay; the vehicle owns the bill and vehicle totals count it once.
- [ ] Confirm the expected view across repeat visits to the same project and the treatment of maintenance/history corrections. **Partial:** maintenance-bill edits confirmed on 6 November 2026 with a required reason and full audit history retaining original/prior values; repeat-visit bill presentation confirmed on the same date as separate stays plus a combined project total. The effect of a later historical Project Stay correction/void invalidating a bill's selected context remains unanswered.
- [ ] Keep invoice totals including VAT, vehicle-owned bills, separate insurance totals and date/history-derived project context.
- [ ] Do not add insurance allocation, daily hire, payback calculations or extra expense categories as defaults.
- [ ] Reconcile confirmed answers into the specification before dependent cost behaviour is treated as settled.

## Blocked by

None (can start immediately; decision tickets require the client/setup answer).
