# 18: Attach an original photo or PDF to a maintenance bill

**Status:** Complete and checked-integrated locally, 6 November 2026 — see [checked implementation evidence](../../implementation/ticket-18-evidence.md). The [checked lost-acknowledgement recovery follow-up](../../implementation/ticket-18-recovery-evidence.md) fixes the interrupted-intent assumption and is included in this integration. No production rollout.
**Type:** Implementation.
**Proposed triage:** complete locally; coordinator-owned checked integration completed.
**Coverage:** User stories 15; Interview Q29.

## What to build

Optionally attach and reopen an original maintenance invoice image or PDF from its vehicle-owned bill.

## Acceptance criteria

- [x] Keep the bill attachment optional; a valid bill can be saved without a file.
- [x] Support the agreed image and PDF originals through private managed storage and authorized reading.
- [x] Reject unsupported files and show upload/read failures without losing the bill or pretending its evidence saved.
- [x] Preserve attachment ownership with the bill and vehicle when the vehicle changes projects.
- [x] Keep privileged storage credentials and desktop file access out of renderer/phone code.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Save/reopen a bill with an image, with a PDF and without an attachment, plus upload failure and unauthorized access cases. Mutate optionality, file authorization and false upload success.

## Satisfied prerequisites

- 06 — Move photo and gallery workflows behind the service.
- 17 — Record vehicle-owned maintenance bills and VAT-inclusive totals.
