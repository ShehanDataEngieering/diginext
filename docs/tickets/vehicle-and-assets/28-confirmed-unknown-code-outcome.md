# 28: Implement the client-confirmed unknown-code outcome

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Interview Q21.

## What to build

Make the mobile website follow the actual client answer when a scanned Serial/ID is absent from inventory.

## Acceptance criteria

- [ ] Implement the recorded Q21 outcome; do not silently treat the provisional choice as approved.
- [ ] If A is confirmed, show Asset not found, leave assignments unchanged, keep the selected project and allow the next scan; registration remains on desktop.
- [ ] If B is confirmed, use the explicitly approved registration fields and permissions before creating a valid unit and applying normal assignment/condition checks; split additional scope if it no longer fits this slice.
- [ ] Never attach an unknown code to an unrelated unit, create duplicate identities or report an assignment before a successful save.
- [ ] Cover cancellation, failure and retry for the chosen branch without introducing unagreed offline sync.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Add the first failing unknown-code end-to-end test only after Q21 is answered, then implement the chosen branch. Mutate accidental registration/assignment, lost project selection and false success.

## Blocked by

- 25 — Scan ordinary units from one mobile website.
- 27 — Ask the client Q21 about unknown scanned codes.
