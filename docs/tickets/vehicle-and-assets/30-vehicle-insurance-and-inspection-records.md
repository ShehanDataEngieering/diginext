# 30: Maintain vehicle insurance and official inspection deadlines

**Status:** Complete locally — checked integration, 6 November 2026.
**Type:** Implementation.
**Proposed triage:** checked and integrated locally.
**Coverage:** User stories 3, 17, 20, 21, 24, 27; Interview Q11, Q14, Q17.

## What to build

Open a vehicle to view its insurance details and let authorized staff maintain policies and official next inspection dates.

The coordinator's [release-gate refinement](../../implementation/reminder-release-gates.md) releases this record-only work from the unavailable email setup. Ticket 29's authority, account-protection and completion/history policies are confirmed; Ticket 29 itself stays OPEN for sender/integration setup, private recipients and actual delivery qualification. This local software qualification supplies no sender/provider setup or email delivery. See [the checked implementation evidence](../../implementation/ticket-30-evidence.md); coordinator checked integration is documented in [the integration evidence](../../implementation/ticket-30-integration.md).

## Acceptance criteria

- [x] Record insurance company, policy number, start/expiry dates and premium, using the supplied insurance-tracker SEK context.
- [x] Display policy status and days remaining; keep insurance amounts separate from maintenance totals.
- [x] Use the manually entered official next inspection deadline and never infer an annual deadline solely from vehicle age.
- [x] Enforce the confirmed Avishka/designated-staff update capabilities at the service boundary, without changing unrelated account-management policy.
- [x] Record renewals, completed inspections and replacement deadlines through the agreed completion/history workflow.
- [x] Preserve earlier vehicle assignments and bill history while policy/deadline records change.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Exercise authorized record/save/reload and denied ordinary-staff updates from vehicle details. Mutate designation checks, wrong deadline/status and accidental maintenance/insurance mixing.

## Blocked by

- 14 — Register vehicles and open their detail records (checked complete).
- 29 — Confirm record update authority, protected-account lifecycle and completion/history (confirmed policy subset satisfied). Remaining sender/integration, recipient and delivery setup gates outbound delivery, not local record implementation; Ticket 29 stays OPEN.
