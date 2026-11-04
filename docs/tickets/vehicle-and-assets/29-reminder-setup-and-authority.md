# 29: Confirm reminder sender, recipients and update authority

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Client/setup decision.
**Proposed triage:** needs-info; blocking edges determine whether work may start.
**Coverage:** User stories 22, 23, 24, 25, 26, 27; Interview Q13, Q14, Q15, Q16, Q17.

## What to build

Record the configuration and authority needed to send insurance/inspection reminders and maintain their deadlines.

## Acceptance criteria

- [ ] Confirm the organization's Outlook-compatible sender/integration and how Finance and Avishka recipient addresses will be provisioned through private configuration.
- [ ] Identify Avishka and designated staff allowed to update renewals/inspection deadlines, and who can change schedules and recipient settings.
- [ ] Define the completion and next-deadline workflow and the required renewal/inspection history.
- [ ] Resolve the overdue starting anchor, handling of missed runs or edited deadlines, duplicate policy, failed-delivery retries and uncertain provider outcomes.
- [ ] Keep the confirmed 60/30/7 defaults, per-vehicle edits, weekly overdue reminders and manually entered official inspection deadlines.
- [ ] Record answers without putting credentials or private recipient configuration into public issue text; do not enable live customer mail merely by closing this ticket.

## Blocked by

None (can start immediately; decision tickets require the client/setup answer).
