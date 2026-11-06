# 19: Show vehicle bills during each Project Stay

**Status:** Complete and checked-integrated locally, 6 November 2026. See [final evidence](../../implementation/ticket-19-final-evidence.md). No production rollout.
**Type:** Implementation.
**Proposed triage:** complete locally; coordinator-owned checked integration completed.
**Coverage:** User stories 18, 19; Interview Q12.

## What to build

From a project's vehicle context, see stay days and maintenance that occurred during its historical stay, with access to all vehicle bills.

## Acceptance criteria

- [x] Derive project context from the maintenance date and historical stay rather than transferring bill ownership to a project.
- [x] Show the relevant bills and VAT-inclusive maintenance total with project days for the selected vehicle/project.
- [x] Use the confirmed ambiguous-date and repeated-visit rules; an unresolved attribution must remain explicit rather than silently duplicated.
- [x] Keep the complete vehicle bill history reachable and make subsequent vehicle moves leave earlier context intact.
- [x] Do not double count a bill in vehicle totals because it appears in a project view or invent project insurance allocation.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Record bills before, during and after two stays and verify project and vehicle views after onward transfer. Mutate current-project attribution, interval boundaries and duplicate counting.

## Satisfied prerequisites

- 15 — Assign vehicles to projects with mileage and Project Days.
- 17 — Record vehicle-owned maintenance bills and VAT-inclusive totals.
