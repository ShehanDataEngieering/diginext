# 26: Capture valuable-kit evidence in the mobile website

**Status:** Bounded local software checked-integrated, 6 November 2026; final Ticket 25/device acceptance remains required.
**Type:** Implementation.
**Proposed triage:** local software integrated; final physical/hosting acceptance blocked.
**Coverage:** User stories 43, 44, 45, 46, 47, 49, 54; Interview Q3, Q5, Q6, Q7, Q25, Q28.

## What to build

Use the mobile website to scan valuable units and capture required condition photos/checklists for assignment, transfer and return.

The coordinator [permits bounded software work](../../implementation/phone-release-gates.md) from checked21 and checked25 local composition. No target-device, hosting or final acceptance is inferred, and all original criteria remain unchecked.

The [bounded local software record](../../implementation/ticket-26-local-software.md) describes the website implementation, real disposable qualification and remaining physical/hosting gates. It does not complete this ticket or its Ticket 25 dependency.

The [checked integration](../../implementation/ticket-26-integration.md) preserves all 323 qualified technical inputs and the targeted-read correction. Ticket 26 remains incomplete: actual phones, browser versions/access, HTTPS camera and hosting still require acceptance. No original checkbox below is closed by controlled-camera Linux tests.

## Acceptance criteria

- [ ] Use the agreed handover/return interaction and checklist definitions; require at least one clear overview photo and completed component checks for valuable movements.
- [ ] Allow additional images without demanding a separate photo of every part; keep normal-unit photos optional.
- [ ] Save the condition evidence and movement as a complete logical action before showing success.
- [ ] Record missing/damaged-part physical returns with a Review Hold and make later phone/desktop attempts to reassign fail until authorized review.
- [ ] Retain immutable snapshots and make incomplete uploads or retries visibly recoverable without inventing an offline queue.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Run mobile-to-history outgoing/transfer/issue-return journeys against the real service, and verify the resulting hold from desktop. Mutate photo/checklist requirements, snapshot retention and hold enforcement.

## Blocked by

- 21 — Checked and integrated valuable movement checks and holds.
- 25 — Checked local software supplies the bounded implementation base; its original physical/external gates remain required for final acceptance.
