# 28: Implement the client-confirmed unknown-code outcome

**Status:** Bounded local software checked and integrated, 6 November 2026. Ticket 28 remains incomplete pending original Ticket 25/device/hosting acceptance.
**Type:** Implementation.
**Proposed triage:** ready-for-agent for the coordinator-released bounded software scope; final acceptance retains Ticket 25 gates.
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

The coordinator [released bounded local software](../../implementation/phone-release-gates.md) from checked25 composition. Begin one actual A unknown-code journey through the real website/service path. If existing behavior already satisfies it, report characterization honestly rather than inventing a RED or unnecessary production change. Scan a known unit, an unknown code and another known unit with one selected project. Verify Asset not found for the unknown, no unknown registration/reservation or assignment change, retained project selection and successful continuation; known-unit success requires a real save. Exercise lookup/transport/authentication failures and save failure/retry separately, without converting them into not-found or success. Mutate accidental registration/assignment or ID creation, lost selection, false found/write and failure conflation. These are Ticket 28’s own required checks; do not adopt earlier phone cases as its fresh acceptance.

## Blocked by

- 25 — Scan ordinary units from one mobile website.

Satisfied decision prerequisite: 27 — actual client/team-confirmed A, decision-complete locally. Checked25 local software permits bounded implementation; its original physical/external gates still block final acceptance. All criteria above remain unchecked.

## Bounded local software evidence

See [the local software checkpoint and limits](../../implementation/ticket-28-local-software.md). This records software qualification separately from final acceptance: the original criteria above remain unchecked, Ticket 25 remains incomplete, physical/hosting gates are unwaived and the checked count remains 22/33. Coordinator integration is separate.

The coordinator checked-integrated feature `430cf8ddab91fb556d9288461d640d23ef39c3e9` with all294 tested technical inputs unchanged. See [bounded integration evidence](../../implementation/ticket-28-integration.md); no original criterion is checked off or physical acceptance inferred.
