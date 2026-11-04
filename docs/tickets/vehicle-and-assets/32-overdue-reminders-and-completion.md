# 32: Repeat weekly overdue reminders until completion

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 26, 27; Interview Q16, Q17.

## What to build

Keep outstanding insurance/inspection deadlines visible through weekly emails and stop the old deadline after authorized completion.

## Acceptance criteria

- [ ] Apply the agreed overdue anchor and continue weekly messages to the correct Finance or Avishka recipients while a deadline remains outstanding.
- [ ] Stop the old reminder generation after renewal/inspection completion and its next deadline are recorded through the authorized workflow.
- [ ] Make the next deadline eligible for its own advance schedule without leaving a stale overdue stream active.
- [ ] Preserve completion/delivery history and handle retries, failed deliveries and concurrent completion/worker runs according to the agreed policy.
- [ ] Do not treat opening the app, a recipient reading an email, or an unauthorized update as completion.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Exercise advance-to-overdue-to-weekly-repeat-to-completion-to-new-deadline as one public worker/application journey. Mutate weekly timing, completion checks, authorization and stale-deadline cancellation.

## Blocked by

- 31 — Send hosted advance insurance and inspection reminders.
