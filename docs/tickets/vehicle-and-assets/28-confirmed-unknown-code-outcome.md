# 28: Implement the client-confirmed unknown-code outcome

**Status:** Blocked — Ticket 27 decision-complete locally on 6 November 2026; Ticket 25 remains pending. No implementation or software acceptance.
**Type:** Implementation.
**Proposed triage:** ready-for-agent only after Ticket 25 is complete; not released by the Q21 answer alone.
**Coverage:** Interview Q21.

## What to build

Implement only confirmed **A** when a scanned Serial/ID is absent from inventory: show **Asset not found**, skip and continue with the selected project preserved; registration stays on desktop. The actual client/team answer on 6 November 2026 was exactly **A confirmed: show “Asset not found”, skip and continue; register on desktop**; see [Ticket 27](27-client-q21-unknown-code-decision.md). This supersedes Shehan's earlier provisional A preference.

B mobile registration is not selected. No mobile create form, registration fields/permissions, automatic ID minting or identity reservation belongs in this slice. This decision does not resolve Ticket 23's hardware/device/decoder/label inputs or establish browser compatibility.

## Acceptance criteria

- [ ] Implement the actual client/team-confirmed A outcome recorded in Ticket 27.
- [ ] Show Asset not found, leave assignments unchanged, keep the selected project and allow the next known-unit scan; registration remains on desktop.
- [ ] Distinguish a successful lookup with no matching asset from transport, save and authentication failures; report failures accurately without false found results or successful writes.
- [ ] Never attach an unknown code to an unrelated unit, create duplicate identities or report an assignment before a successful save.
- [ ] Cover skip/continue, cancellation, failure and retry for A without introducing unagreed offline sync.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

After Ticket 25 is complete and the coordinator releases this implementation, begin with one failing A unknown-code journey through the real mobile website/service path. Scan a known unit, an unknown code and another known unit with one selected project. Verify Asset not found for the unknown, no unknown registration/reservation or assignment change, retained project selection and successful continuation; known-unit success requires a real save. Exercise lookup/transport/authentication failures and save failure/retry separately, without converting them into not-found or success. Mutate accidental registration/assignment or ID creation, lost selection, false found/write and failure conflation. No software checks have been executed for this documentation release.

## Blocked by

- 25 — Scan ordinary units from one mobile website.

Satisfied decision prerequisite: 27 — actual client/team-confirmed A, decision-complete locally. Ticket 25 remains the implementation blocker; all criteria above remain unchecked.
