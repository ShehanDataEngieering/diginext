# 22: Review held kits and record evidence corrections

**Status:** Complete locally — checked integration, 7 November 2026.
**Type:** Implementation.
**Proposed triage:** checked and integrated locally.
**Coverage:** User stories 48, 49, 50; Interview Q8, Q25.

## What to build

Let Avishka and designated reviewers resolve a held kit while preserving its original evidence and any later correction.

The [checked integration](../../implementation/ticket-22-integration.md) preserves qualified source and original acceptance text, appends actual migration14 after unchanged1–13, and includes the checked targeted phone reader. Physical-phone, hosting and real email acceptance remain separate gates.

## Acceptance criteria

- [x] Provide a review workflow that shows the missing/damaged parts and the original completed check.
- [x] Only Avishka and designated reviewers can clear a hold at the trusted boundary, using the agreed release criteria.
- [x] A cleared unit becomes eligible for reassignment; an unreviewed or unauthorized attempt leaves it blocked.
- [x] Record corrections separately with the agreed actor/time/reason details and retain the original photos and checklist.
- [x] Gallery, checklist and correction changes must not rewrite an earlier handover or make its export lose evidence.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Verify denied ordinary-staff release, authorized review-to-reassignment and correction/history/export journeys. Mutate designation checks, hold clearing and replacement of original evidence.

## Blocked by

- 21 — Track valuable units with movement checks and review holds.
