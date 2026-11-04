# 05: Move catalogue and project assignment actions behind the service

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 54; Review: credential-packaging.

## What to build

Create and edit Items, Item Units and Projects, and move units between projects through the trusted service.

## Acceptance criteria

- [ ] Preserve the existing catalogue, unit, project, dashboard and assignment behaviours through desktop IPC backed by authenticated application operations.
- [ ] Keep changes atomic and return the saved state through the public detail/history interfaces.
- [ ] Preserve quantity-only manual workflows and existing retirement/status rules; do not create a separate scanning identity.
- [ ] Keep public client contracts compatible during migration and isolate privileged database access to the trusted runtime for these actions.
- [ ] Limit this migration batch to catalogue/project/unit operations; photo, workbook and account workflows have their own tickets.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Use a signed-in create/edit/assign/return journey through the real service and database. Mutation checks must catch an unauthorized write, false success or partial assignment update.

## Blocked by

- 04 — Serve a signed-in dashboard through a trusted backend.
