# 13: Preserve handover evidence and completed exports

**Status:** Implemented and checked locally — coordinator integration pending.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 49, 53; Interview Q25; Review: handover-export.

## What to build

Reopen a completed handover and its workbook after units move away, retaining the recorded evidence.

## Acceptance criteria

- [x] Load a handover's recorded unit identities rather than filtering only units still assigned to its old project.
- [x] Preserve snapshots for newly completed handovers, including the relevant original photos, audit dates and remarks, with room for checklist answers added by the valuable-kit flow.
- [x] Later gallery edits or unit cleanup cannot remove objects required by completed evidence; historical evidence remains accessible through the public history/export interfaces.
- [x] Do not fabricate original snapshots for legacy handovers where the facts were never captured; distinguish known recovered data from unavailable historical evidence.
- [x] Reopen the actual exported workbook and verify its evidence fields after transfer/return/retirement.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Reproduce the current completed-handover export failure first. Mutate source-project lookup, snapshot replacement and deletion of still-referenced evidence.

## Blocked by

- 02 — Upgrade existing inventory through versioned PostgreSQL migrations.
- 07 — Move workbook imports and handover workflows behind the service.

## Local delivery

Migration 8 captures immutable completion evidence and original private object ownership. The final 88-case baseline and 17 intended critical mutant kills passed, with both fresh review findings resolved by the owner. See [implementation, RED/GREEN and delivery evidence](../../implementation/ticket-13-evidence.md) for exact hashes, qualification scope and retained limitations. No valuable-kit/checklist/reviewer/hold policy or unanswered decision is implemented here.
