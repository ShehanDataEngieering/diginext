# 31: Send hosted advance insurance and inspection reminders

**Status:** Bounded LOCAL worker software released; final hosted/provider acceptance remains blocked.
**Type:** Implementation.
**Proposed triage:** ready-for-agent for bounded local scope only; external acceptance remains gated.
**Coverage:** User stories 22, 23, 25; Interview Q13, Q15.

## What to build

Deliver due insurance emails to Finance and inspection emails to Avishka even when all desktop apps and staff computers are off.

The coordinator releases local scheduling/outbox/capture-inbox development against checked Ticket 30 under [the explicit release gates](../../implementation/reminder-release-gates.md). This does not waive hosted infrastructure, actual approved integration, private recipients or controlled real-provider staging acceptance. All original criteria below remain unchanged and unchecked.

## Acceptance criteria

- [ ] Run scheduling on trusted hosted infrastructure, not Electron timers, using each vehicle's stored deadline and agreed calendar rules.
- [ ] Apply 60/30/7-day defaults and authorized per-vehicle schedule edits.
- [ ] Route insurance and inspection messages to their separate configured recipient groups using the agreed sender integration.
- [ ] Record honest provider acceptance/failure/uncertain outcomes and apply the agreed retry/duplicate policy; repeated runs must not intentionally create duplicate logical notifications.
- [ ] Handle changed deadlines and missed runs according to the recorded policy and keep secrets server-side.
- [ ] Demonstrate a controlled staging send while the desktop app is closed; use dedicated test recipients and authorization for any real-provider smoke check.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Drive the hosted entry point with a controlled clock and real application persistence, observing a mail sink plus a controlled provider smoke check. Mutate deadline selection, 60/30/7 boundaries, recipient routing and duplicate/failure handling.

## Blocked by

- 30 — Checked complete locally; bounded local worker development is released.
- 29 — Actual approved sender integration, private recipient provisioning and chosen-provider delivery qualification remain open. The [record-only release refinement](../../implementation/reminder-release-gates.md) does not waive this outbound-delivery gate or any acceptance criterion above.
