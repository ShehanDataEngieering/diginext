# 24: Print QR labels and scan units on desktop

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 30, 31, 32, 33, 34, 35, 36, 38; Interview Q19, Q20, Q22, Q23, Q27.

## What to build

Print a readable QR label for an existing unit and use a desktop scanner to assign successive units to a selected project.

## Acceptance criteria

- [ ] Generate labels using the agreed layout, encoding the existing Serial/ID and printing the same value as readable text.
- [ ] Use the agreed handheld input/format support and keep the project selected across repeated scans.
- [ ] Resolve existing identity exactly, show the current project and confirm a cross-project transfer before any move.
- [ ] Apply valuable-unit evidence/hold rules and only report success after the server save; a repeated scan must not become a second logical transfer.
- [ ] Leave quantity-only items in the manual desktop workflow and do not invent/register identities automatically from a failed lookup.
- [ ] Honor the fixed export convention and verify an actual print/scan round-trip on the agreed hardware.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Drive print-to-decoded-ID-to-confirmed-assignment through the desktop boundary. Mutate wrong encoded identity, skipped confirmation, duplicate completion and bypassed condition checks; record actual hardware checks separately.

## Blocked by

- 10 — Search Item Units and transfers by Serial/ID.
- 21 — Track valuable units with movement checks and review holds.
- 23 — Confirm scanner formats, connections and QR label layout.
