# 13: Preserve handover evidence and completed exports

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 49, 53; Interview Q25; Review: handover-export.

## What to build

Reopen a completed handover and its workbook after units move away, retaining the recorded evidence.

## Acceptance criteria

- [ ] Load a handover's recorded unit identities rather than filtering only units still assigned to its old project.
- [ ] Preserve snapshots for newly completed handovers, including the relevant original photos, audit dates and remarks, with room for checklist answers added by the valuable-kit flow.
- [ ] Later gallery edits or unit cleanup cannot remove objects required by completed evidence; historical evidence remains accessible through the public history/export interfaces.
- [ ] Do not fabricate original snapshots for legacy handovers where the facts were never captured; distinguish known recovered data from unavailable historical evidence.
- [ ] Reopen the actual exported workbook and verify its evidence fields after transfer/return/retirement.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Reproduce the current completed-handover export failure first. Mutate source-project lookup, snapshot replacement and deletion of still-referenced evidence.

## Blocked by

- 02 — Upgrade existing inventory through versioned PostgreSQL migrations.
- 07 — Move workbook imports and handover workflows behind the service.
