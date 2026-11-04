# 14: Register vehicles and open their detail records

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 1, 2, 3; Interview Q11.

## What to build

Open Vehicles above Settings, register a vehicle and select it to view its saved registration, type and owner.

## Acceptance criteria

- [ ] Add the Vehicles navigation position and a vehicle-first list/detail workflow.
- [ ] Persist registration number, vehicle type and owner and return the saved vehicle after refresh or a new session.
- [ ] Use authenticated application operations and versioned schema changes; keep vehicle identity separate from Item types and drivers.
- [ ] Show honest empty states for project history, mileage, bills and deadlines until their respective slices are implemented.
- [ ] Keep the existing desktop navigation and inventory workflows working.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Use a real desktop create/select/reload vehicle journey. Mutate incorrect vehicle lookup or failed-save handling.

## Blocked by

- 02 — Upgrade existing inventory through versioned PostgreSQL migrations.
- 04 — Serve a signed-in dashboard through a trusted backend.
