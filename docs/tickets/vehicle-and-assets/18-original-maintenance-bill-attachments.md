# 18: Attach an original photo or PDF to a maintenance bill

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 15; Interview Q29.

## What to build

Optionally attach and reopen an original maintenance invoice image or PDF from its vehicle-owned bill.

## Acceptance criteria

- [ ] Keep the bill attachment optional; a valid bill can be saved without a file.
- [ ] Support the agreed image and PDF originals through private managed storage and authorized reading.
- [ ] Reject unsupported files and show upload/read failures without losing the bill or pretending its evidence saved.
- [ ] Preserve attachment ownership with the bill and vehicle when the vehicle changes projects.
- [ ] Keep privileged storage credentials and desktop file access out of renderer/phone code.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Save/reopen a bill with an image, with a PDF and without an attachment, plus upload failure and unauthorized access cases. Mutate optionality, file authorization and false upload success.

## Blocked by

- 06 — Move photo and gallery workflows behind the service.
- 17 — Record vehicle-owned maintenance bills and VAT-inclusive totals.
