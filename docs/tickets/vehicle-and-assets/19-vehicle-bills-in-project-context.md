# 19: Show vehicle bills during each Project Stay

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 18, 19; Interview Q12.

## What to build

From a project's vehicle context, see stay days and maintenance that occurred during its historical stay, with access to all vehicle bills.

## Acceptance criteria

- [ ] Derive project context from the maintenance date and historical stay rather than transferring bill ownership to a project.
- [ ] Show the relevant bills and VAT-inclusive maintenance total with project days for the selected vehicle/project.
- [ ] Use the confirmed ambiguous-date and repeated-visit rules; an unresolved attribution must remain explicit rather than silently duplicated.
- [ ] Keep the complete vehicle bill history reachable and make subsequent vehicle moves leave earlier context intact.
- [ ] Do not double count a bill in vehicle totals because it appears in a project view or invent project insurance allocation.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Record bills before, during and after two stays and verify project and vehicle views after onward transfer. Mutate current-project attribution, interval boundaries and duplicate counting.

## Blocked by

- 15 — Assign vehicles to projects with mileage and Project Days.
- 17 — Record vehicle-owned maintenance bills and VAT-inclusive totals.
