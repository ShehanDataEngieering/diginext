# 17: Record vehicle-owned maintenance bills and VAT-inclusive totals

**Status:** Ready locally — Tickets 14 and 16 satisfied on 6 November 2026. Implementation and software acceptance remain pending; the coordinator owns checked root integration and release to implementation.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 3, 13, 14, 16, 17, 19; Interview Q11, Q12, Q30.

## What to build

Enter maintenance work against a vehicle and see its complete bill history with yearly and overall totals including VAT.

## Acceptance criteria

- [ ] Record the vehicle, maintenance date, description and VAT-inclusive invoice-total amount using the confirmed currency rules.
- [ ] Show complete bill history and yearly/lifetime maintenance totals from the vehicle detail view.
- [ ] Two included-VAT bills of 1,250 and 750 in the same currency/year total 2,000; do not subtract VAT or include insurance premiums.
- [ ] Keep bill ownership on the vehicle regardless of its current or later project.
- [ ] Use precise amount storage and validation and expose save failures accurately; the agreed correction behaviour must not erase history silently.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Enter bills through the real desktop and read totals/history after reload. Mutate VAT removal, an omitted bill, year boundaries and mixing insurance or duplicated project context into maintenance totals.

## Blocked by

None outstanding locally. Satisfied prerequisites:

- 14 — Register vehicles and open their detail records (complete locally).
- 16 — Confirm maintenance currency and date-based project context (decision-complete on 6 November 2026).
