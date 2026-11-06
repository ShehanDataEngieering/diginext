# 21: Track valuable units with movement checks and review holds

**Status:** Complete — checked and integrated locally, 6 November 2026.
**Type:** Implementation.
**Proposed triage:** complete locally; public tracker publication remains separate.
**Coverage:** User stories 39, 40, 41, 43, 44, 45, 46, 47, 49, 54; Interview Q3, Q4, Q5, Q6, Q7, Q9, Q10, Q25, Q28.

## What to build

Mark individual units valuable, see their project days, and record required kit evidence when they move or return.

## Acceptance criteria

- [x] Keep valuable designation at Item Unit level, preserving existing Item types/categories, and provide a dedicated current-project/stay-history view.
- [x] Require at least one clear overview photo and the agreed parts checklist for valuable outgoing, return and transfer checks; allow extra photos.
- [x] Keep ordinary-unit photos optional and enforce required checks at trusted operations across desktop edits, imports and closeouts, not only the new screen.
- [x] Record a physical return with missing/damaged components and put the unit on a Review Hold that prevents any reassignment.
- [x] Preserve completed photo/checklist snapshots even when the current gallery/component list changes.
- [x] Show Project Days only, using the agreed rule; do not add daily charges or purchase-cost recovery.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Use a complete valuable-kit outgoing/transfer/problematic-return journey and attempt bypasses through other entry points. Mutate required evidence, missing-part holds, assignment blocking and day counts.

## Blocked by

None outstanding locally. Satisfied prerequisites:

- 12 — Record every Item Unit move as a dated Project Stay (checked and integrated).
- 13 — Preserve handover evidence and completed exports (checked and integrated).
- 20 — Confirm valuable-kit checklists and review authority (decision-complete locally: seven policies and private identity confirmation; checked integration belongs to the coordinator).

Use [Ticket 20](20-valuable-kit-review-decisions.md) for reviewer powers, reasoned exceptions, explicit hold release, staff corrections, indefinite retention and the narrow protected-account lifecycle exception. Trusted authority uses verified issuer plus immutable subject and fails closed if unconfigured. Production identity is private configuration and never an automated-test fixture; use uniquely owned disposable test accounts/issuer/subject. Checked implementation and acceptance are recorded in [Ticket 21 evidence](../../implementation/ticket-21-evidence.md). Ticket 22 release/correction software remains separate.
