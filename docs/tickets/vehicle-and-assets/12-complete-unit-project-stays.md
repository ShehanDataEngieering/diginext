# 12: Record every Item Unit move as a dated Project Stay

**Status:** Complete locally and checked into `feat/new-requirements` — implementation, end-to-end qualification, scoped mutants and both independent review axes checked.
**Type:** Implementation.
**Proposed triage:** completed locally; tracker publication remains separate.
**Coverage:** User stories 9, 10, 11, 54; Interview Q10, Q23, Q24.

## What to build

Follow complete unit assignment history regardless of whether a move came from editing, bulk transfer, import or project closeout.

## Acceptance criteria

- [x] Record the actual event date, entry time and agreed assignment-person/entry-actor information while updating the current assignment atomically.
- [x] Cover creation with an assignment, edits, explicit/bulk transfers, workbook reconciliation, returns and closeouts; no path silently skips history.
- [x] Preserve historical stays and apply the agreed date-difference rule, including same-day zero and ongoing stays up to today.
- [x] Reject stale/conflicting source assignments and make repeated completion requests produce one logical move/history entry.
- [x] Expose history through public project/unit views and preserve quantity-only manual workflows without inventing visible scan IDs.
- [x] Use the agreed timeline/correction rules and clearly identify legacy gaps.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Local delivery

See [Ticket 12 evidence](../../implementation/ticket-12-evidence.md): migration 7 after checked Ticket 09, 43 fresh equipment/public-boundary cases, 35 affected workflow regressions and 51 fresh critical mutant kills. Both independent read-only axes found five material issues in total; the owner fixed all five with actual RED/GREEN and mutation regressions. Type/build, public-only Linux packaging, private policies, upgrade/restart, actor/accounts, calendar and rollback/retry checks passed. Historical handover snapshots remain Ticket 13. Coordinator-owned checked root integration is complete; remote publication remains separate.

## Testing notes

Drive the same movement outcomes through each real user entry point and read history publicly. Mutate missing-history writes, off-by-one days, concurrency checks and duplicate-save prevention.

## Blocked by

- 02 — Upgrade existing inventory through versioned PostgreSQL migrations.
- 07 — Move workbook imports and handover workflows behind the service.
- 11 — Confirm movement dates, mileage and assignment-person rules.
