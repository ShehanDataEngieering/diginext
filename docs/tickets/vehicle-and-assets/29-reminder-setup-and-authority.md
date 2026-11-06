# 29: Confirm reminder sender, recipients and update authority

**Status:** OPEN / needs-info — seven policies plus one setup-status fact recorded, 6 November 2026; sender/integration setup, private recipients and actual delivery qualification remain open.
**Type:** Client/setup decision; partial documentation checkpoint only.
**Proposed triage:** needs-info; blocking edges determine whether work may start.
**Coverage:** User stories 22, 23, 24, 25, 26, 27; Interview Q13, Q14, Q15, Q16, Q17.

**Current implementation gate:** After the checked completion/history checkpoint, the coordinator [separated record implementation from outbound delivery setup](../../implementation/reminder-release-gates.md). Ticket 30 may now implement its local record workflow using the confirmed authority/protection/history policies. Earlier checkpoint statements that Ticket 30 was unreleased describe those checkpoints. Ticket 29 remains OPEN, with unchanged decision criteria and no real mail authorization; sender setup, private recipients and actual chosen-provider qualification still gate outbound delivery.

## What to build

Record the configuration and authority needed to send insurance/inspection reminders and maintain their deadlines. This checkpoint records actual answers without implementing reminders or releasing Ticket 30.

## Actual human policy answers — 6 November 2026

| Question | Exact answer |
| --- | --- |
| Who may maintain insurance renewals, inspection deadlines, reminder schedules and recipient settings? | “Avishka and staff she explicitly appoints (recommended)” |
| Should appointed insurance/reminder maintainers share the protected-account lifecycle rules? | “Yes, apply the same protection (recommended)” |
| Which timezone and daily check time should the hosted reminder process use? | “Europe/Stockholm at 08:00 daily” |
| When should the first overdue reminder be sent, followed by weekly reminders until authorized completion and the next deadline are recorded? | “First day after the deadline, then every 7 days (recommended)” |
| After missed runs or a deadline edit, how should reminders catch up for each outstanding insurance or inspection deadline? | “Send one most urgent currently relevant reminder; no backlog burst (recommended)” |
| If an email request times out after the provider may have accepted it, how should the system handle that uncertain outcome? | “Retry confirmed failures; hold uncertain outcomes for Avishka/appointed-staff review (recommended)” |
| For a renewal or completed inspection, should staff enter the completion date and new expiry/official deadline together, retaining full history and requiring a reason for corrections? | “Yes—require both dates, full history and correction reasons (recommended)” |

Avishka and staff she explicitly appoints may maintain all four areas: insurance renewals, inspection deadlines, reminder schedules and recipient settings. Only Avishka appoints/removes this separate Reminder Maintainer capability. Kit reviewer status and ordinary account-management access grant no reminder-maintainer capability automatically; reminder appointment does not grant kit reviewer powers.

Appointed reminder maintainers share the narrow protected-account lifecycle rules already confirmed for Avishka/reviewers in [Ticket 20](20-valuable-kit-review-decisions.md). Only Avishka or the verified owner of the target protected account may reset its password, disable it or delete it. Ordinary-account management for other accounts remains unchanged.

The hosted reminder process checks daily at **08:00 Europe/Stockholm civil time**, including daylight-saving transitions. This time is independently confirmed, not inferred from Project Days. Do not substitute 09:00, device-local time or fixed UTC08:00.

The first overdue reminder is scheduled for **deadline +1 civil day**, then every **7 civil days**: deadline +1, +8, +15, and so on, at the confirmed **Europe/Stockholm civil 08:00**, including DST. Continue until authorized completion and the next deadline are recorded. These nominal scheduled slots remain independent of the fifth catch-up answer below.

After missed runs or a deadline edit, re-evaluate the current effective state of each outstanding insurance/inspection deadline and send one most urgent currently relevant catch-up reminder per outstanding deadline. Send no backlog burst or obsolete old-deadline notices. Nominal deadline +1, +8, +15 civil-day slots at Stockholm 08:00 remain independently confirmed; neither last-send-based rephasing nor an exact-once provider guarantee is selected by this answer.

Automatically retry confirmed failures. Hold an uncertain provider attempt for review by Avishka or staff she explicitly appointed as Reminder Maintainers; do not automatically resend that uncertain attempt. Kit reviewer status alone grants no reminder-outcome review authority. This is not an exactly-once provider guarantee, and no retry count, backoff default or last-send-based rephasing is confirmed by this answer.

For an insurance renewal or completed inspection, authorized Reminder Maintainers must record the completion date together with the new insurance expiry or manually entered official inspection deadline. Neither date alone completes this workflow. Retain the full prior completion/deadline history; corrections require a reason and preserved audit history under the existing verified actor and Entry Time conventions. This answer settles the completion/history workflow policy; no ambiguity from this question remains.

Avishka's existing live account identity was already privately confirmed by the coordinator for Ticket 20. Do not repeat a production lookup or publish any raw identity, private path/value or identity hash. This sign-in identity does not confirm reminder recipient addresses. Future trusted capabilities must fail closed if unconfigured and bind to verified provider issuer plus immutable subject, never names, user_metadata, display names, admin flags or email recreation. Production identity is never an automated-test account; future implementation uses uniquely owned disposable fixtures.

## Actual sender/integration availability — 6 November 2026

Asked “Is an Outlook/Microsoft 365 sender mailbox and an approved automated-email integration already available for these reminders?”, the human answered exactly:

> Neither is set up yet

This records setup availability alongside the seven confirmed policies. The sender mailbox and approved automated-email integration are unavailable; actual sender/provider setup, private recipient provisioning and delivery qualification remain unresolved. This answer selects no provider/integration mechanism and supplies no credentials or recipient addresses. It does not mark setup complete or close Ticket 29.

No purchases, mailbox creation, integration activation, external deployment or customer mail are authorized. The coordinator permits isolated local capture-inbox tests for future software work; those are an implementation/testing choice, not another client policy answer or actual Outlook/M365 integration/delivery acceptance. No such tests run in this documentation checkpoint. The completion/history workflow is now confirmed; sender setup, private recipients and actual chosen-provider delivery qualification remain open.

## Confirmed workflow constraints

- Reminders run on hosted infrastructure outside Electron, even with every staff computer off.
- Insurance reminders go to configurable Finance recipients; inspection reminders go to Avishka. Actual addresses and their private provisioning remain open.
- Advance reminders default to 60/30/7 days before each stored deadline, editable per vehicle by authorized maintainers.
- Weekly overdue reminders continue until authorized completion and the next deadline are recorded. Opening the app or reading an email is not completion. The first overdue slot is deadline +1 civil day, followed by +7 civil-day slots at Stockholm 08:00.
- Use the manually entered official Inspection Deadline, without a vehicle-age formula.
- [Ticket 30](30-vehicle-insurance-and-inspection-records.md) supplies the insurance-tracker SEK context; insurance amounts stay separate from maintenance totals.

These workflow requirements are settled, including both dates together, full prior history and reasoned audited corrections. Only actual sender/integration setup, private recipient provisioning and chosen-provider delivery qualification remain open.

## Remaining actual decisions and setup

- Sender/provider setup and approved integration, including the organization's Outlook-compatible sender — neither the mailbox nor approved integration is set up yet.
- Private Finance/Avishka recipient provisioning and actual recipient addresses, independent of sign-in identity.
- Actual chosen-provider delivery qualification after real setup exists; isolated local capture-inbox tests do not establish Outlook/M365 acceptance.

The coordinator gathers further real answers in this same lane. No parallel interview or invented defaults. Ticket 29 stays OPEN; Ticket 30 remains blocked by it, and Tickets 31/32 retain their dependencies and unchecked software criteria.

## Acceptance criteria

- [x] Record the actual “Neither is set up yet” availability fact, keeping mailbox/integration setup and actual delivery qualification open.

- [ ] Confirm the organization's Outlook-compatible sender/integration and how Finance and Avishka recipient addresses will be provisioned through private configuration.
- [x] Identify Avishka and explicitly appointed staff allowed to update renewals/inspection deadlines, schedules and recipient settings; Avishka appoints/removes the separate capability.
- [x] Confirm protected-account password reset, disable and delete are limited to Avishka or the verified target account owner, preserving ordinary-account management for other accounts.
- [x] Record the independently confirmed daily check at Europe/Stockholm civil 08:00, including DST.
- [x] Require completion date and new insurance expiry/manually entered official inspection deadline together, retain full prior history and require a correction reason with preserved audit history; the completion/history workflow question is resolved.
- [x] Record the first overdue slot at deadline +1 civil day, then every 7 civil days at Stockholm 08:00 until authorized completion and the next deadline.
- [x] Record one most urgent currently relevant catch-up per outstanding deadline after missed runs or deadline edits, without a backlog burst or obsolete old-deadline notices; preserve nominal slots independently.
- [x] Record automatic retry for confirmed failures and a hold for uncertain attempts, reviewed only by Avishka or explicitly appointed Reminder Maintainers; no automatic resend of that uncertain attempt or exactly-once provider guarantee. Retry counts/backoff and last-send-based rephasing are not confirmed client defaults.
- [x] Keep the confirmed 60/30/7 defaults, per-vehicle edits, weekly overdue reminders and manually entered official inspection deadlines.
- [x] Record answers without credentials, private recipient configuration or private sign-in identity; this decision does not authorize live customer mail.

## Verification and scope

Documentation only, continuing immutable three-policy checkpoint `58330099e3ec26f642411256e87de5f3a435a579`, four-policy checkpoint `c077cf9daf8afd820ae027c6debb508d0f472199` and five-policy checkpoint `981c930de8cec8e285f6af6dae58c8a14cb0829b` from checked base `9c968313ed973966f522bb2749c30e966bb2186f`. All earlier commits and evidence directories remain unchanged; checked root integration remains coordinator-owned. The six-policy checkpoint `30d32ea8da8a5209c0a2bae8319f3b435764b1c3` was checked-integrated at `18259512a18e25647deabbd3a62b3d70433c66a5`, with identical tree `db1a3b8fc57e9def18bf4c0a04c34156641d78f4`. The immutable availability checkpoint `897d18b9e2e082a3ce2ef7a9cd4dcebd85cb3c7d` followed that alignment. This completion/history checkpoint continues the same branch from it; all earlier commits and evidence directories are retained. The safe static ship-change gate verifies the exact documentation tree, actual answers and open decisions, links/whitespace, branch/staged secrets, protected artifacts and all 216 accepted Ticket 17 technical hashes in working/index/base/committed bytes (digest `f28a4d7e1a4a4f110ffcb50934a0a291c94a39437345d9242a3cde41cd8eec47`). Released migrations 1–9 are unchanged. Existing software evidence is reused only for identical technical inputs; no new product tests, builds, live checks, RED/GREEN, mutations or review agents are claimed.

This partial checkpoint adds no completion: **19/33 checked and integrated** at the supplied base, including fifteen implementation tickets and decision-complete Tickets 11, 16, 20 and 27. Ticket 23 hardware unknowns and Ticket 21 implementation/acceptance remain separate. Root may advance through coordinator integrations. No software, account, configuration, deployment or mail effects are performed; coordinator-owned checked root integration remains separate.

## Blocked by

No prerequisite ticket; the remaining actual client/setup decisions, unavailable sender/integration and delivery qualification above prevent completion.
