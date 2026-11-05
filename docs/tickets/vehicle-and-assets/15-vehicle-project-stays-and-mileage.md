# 15: Assign vehicles to projects with mileage and Project Days

**Status:** Implemented in the authorized isolated Ticket15 worktree; final validation and two-axis review in progress. Tickets11 and14 are complete. The explicit parallel-worktree instruction supersedes the old after07 scheduling text. See [evidence](../../implementation/ticket-15-evidence.md).
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 3, 4, 5, 6, 7, 8, 9, 10, 11, 12; Interview Q10, Q11, Q24.

## What to build

Hand a vehicle to a project, return or transfer it with displayed mileage, and review its stays from both vehicle and project views.

## Acceptance criteria

- [ ] Capture actual assignment and departure/return dates with displayed odometer readings and the agreed assignment-person information.
- [ ] Show the current project, previous stays/readings and the relevant project's currently assigned vehicles.
- [ ] Apply Monday-to-Tuesday = 1, same-day = 0 and ongoing-to-today counts using the agreed calendar rules; preserve separate entry timestamps.
- [ ] Keep one current assignment, atomic history updates and duplicate/conflict protection under retries or concurrent moves.
- [ ] Respect the agreed historical-correction and mileage rules and label legacy gaps; do not add driver assignment or live tracking.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Exercise assignment-to-transfer-to-return through vehicle/project views, including backdated and same-day examples. Mutate day counting, overwritten readings and stale/double assignment protection.

## Blocked by

- 11 — Confirm movement dates, mileage and assignment-person rules (decision complete on 5 November 2026).
- 14 — Register vehicles and open their detail records (complete locally).
