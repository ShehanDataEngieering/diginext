# Vehicle and asset requirements

Status: specification prepared on 4 November 2026 on `feat/new-requirements`, based on `master` at `96f487f3771414e1a781d9b9bd2503c9ec62564f`. This is a specification change, not an implementation or release of the planned features.

Start with the [feature specification](vehicle-and-asset-management.md). Use the [domain glossary](../../GLOSSARY.md) for terminology and the [testing strategy](testing-strategy.md) for the agreed end-to-end, TDD and mutation-testing approach.

The [ticket breakdown](../tickets/vehicle-and-assets/README.md) contains 33 review drafts with acceptance criteria and blocking edges. The breakdown and tracker/label defaults await approval before publication.

Latest delivery preference: implement phone scanning as one mobile-friendly website for Android and iPhone. Separate native packages are outside this phase; optional PWA installation is not a first-version requirement.

The 30-question interview now has 30 confirmed answers. **Q21 received actual client/team confirmation of A on 6 November 2026:** “A confirmed: show “Asset not found”, skip and continue; register on desktop”. This supersedes Shehan’s earlier provisional A preference, which was not client approval. See [the exact question, answer and decision](../tickets/vehicle-and-assets/27-client-q21-unknown-code-decision.md). Keep the selected project for repeated scanning, leave assignments unchanged for unknown codes and register new assets only on desktop. B mobile registration is not selected.

Ticket 27 is decision-complete locally; [Ticket 28](../tickets/vehicle-and-assets/28-confirmed-unknown-code-outcome.md) remains blocked by Ticket 25, with all implementation criteria unchecked. This decision adds no software acceptance and does not resolve [Ticket 23’s open hardware/device inputs](../tickets/vehicle-and-assets/23-scanner-and-label-inputs.md). Known-asset, vehicle and reminder tickets do not wait for Q21.

The [interview record](https://chatgpt.com/space/page_279d8bc3091c8191ab4834c63682eec8) preserves the discussion and source material. The repository specification is the implementation reference; new confirmed decisions should be reconciled into it. The [client PDF](../../output/pdf/diginext-client-work-summary.pdf) describes the work through scenarios without implementation details.

## Code-review context

Read the [imported review context](../review-context.md) before implementation. Security, migration, serial-search and handover-evidence findings remain open in this checkout. The remote review's cleanup was uncommitted on a different machine; its reported passing type check does not apply to this branch.

The [approved cleanup record](../cleanup-proposal.md) names every removed file and retained duplicate, records the user's explicit approval, and includes local validation. Existing local changes and the client PDF were outside that removal set.

## Suggested delivery order

1. Address privileged-credential distribution, protected-operation authentication and versioned migrations, with failing behaviour checks first. Establish a disposable test environment.
2. Establish complete movement history and immutable handover evidence across existing assignment paths. Fix serial lookup and completed-handover exports.
3. Add vehicle details, project stays, displayed mileage and vehicle-owned maintenance bills.
4. Add valuable-unit checks and review holds, then the phone/desktop scanning flows and printable labels.
5. Add the hosted reminder worker, delivery tracking and authorised completion workflows.

Each step should be a complete vertical slice with its own red → green cycles, end-to-end evidence and scoped mutation results. This order is an engineering proposal; it does not change the agreed scope.

## Issue publication

Matt Pocock's `to-spec` workflow requires a configured issue tracker and the `ready-for-agent` triage label. The GitHub repository has Issues enabled, but only its default labels were found and no tracker/triage setup was found. These specs have **not** been published as issues or labelled ready for implementation. Run `/setup-matt-pocock-skills` to establish that workflow; Q21 is decision-complete; the remaining scanner/device and reminder setup decisions stay open. Tracker publication remains separate from authorised local implementation.
