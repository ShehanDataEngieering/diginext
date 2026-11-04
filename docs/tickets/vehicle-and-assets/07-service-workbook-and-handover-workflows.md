# 07: Move workbook imports and handover workflows behind the service

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 53, 54; Interview Q23; Review: credential-packaging.

## What to build

Import a project workbook, reconcile its movements and complete/export a handover through trusted application operations.

## Acceptance criteria

- [ ] Preserve project import/reconciliation summaries, transfers, closeouts, project exports and handover exports through authenticated service operations.
- [ ] Reuse the trusted catalogue/assignment and private-photo capabilities rather than shipping database/storage credentials to make workbook workflows work.
- [ ] Keep desktop file reading/writing and the fixed Documents export convention in the main process; do not introduce the banned native save dialog.
- [ ] Round-trip representative serialized and quantity-only fixtures and preserve current metadata/stock rules.
- [ ] Keep this transport migration distinct from the historical-evidence correctness fix; do not represent a successful export request as proof its historical content is fixed.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Run import-to-visible-assignment-to-closeout-to-reopened-workbook journeys. Mutate ignored import errors, omitted assignment updates and false export success.

## Blocked by

- 05 — Move catalogue and project assignment actions behind the service.
- 06 — Move photo and gallery workflows behind the service.
