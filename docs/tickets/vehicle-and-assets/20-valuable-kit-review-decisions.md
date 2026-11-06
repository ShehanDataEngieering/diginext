# 20: Confirm valuable-kit checklists and review authority

**Status:** Decision-complete locally, 6 November 2026 — seven policy answers and private existing-account identity confirmation recorded. Checked coordinator integration into `feat/new-requirements` is complete; no software acceptance is claimed.
**Type:** Client/setup decision.
**Proposed triage:** complete locally; no remaining Ticket 20 decision blockers.
**Coverage:** User stories 43, 44, 45, 46, 47, 48, 49, 50; Interview Q5, Q6, Q7, Q8, Q25, Q28.

## What to build

Agree who configures kit checks and who can resolve a problematic return while keeping original evidence.

## Confirmed human answers — 6 November 2026

| Decision | Exact answer |
| --- | --- |
| Who defines and updates a valuable kit's component checklist? | “Avishka and designated reviewers (recommended)” |
| What happens if a required kit photo or checklist is incomplete, while physical returns are still recorded with a review hold? | “Allow exceptions approved by a reviewer, with a reason” |
| Who appoints or removes designated kit reviewers? | “Avishka only (recommended)” |
| When may Avishka or a designated reviewer clear a return hold for missing or damaged parts? | “Also allow acceptance as-is, with a recorded reason and condition” |
| Who may append a correction to a completed check while original photos and checklist answers remain available? | “Any signed-in staff member, with a reason” |
| How long are completed kit photos, checklists, reviewer decisions and corrections retained, including after retirement? | “Keep indefinitely (recommended)” |
| Who may reset passwords, disable or delete Avishka’s and designated reviewers’ protected accounts? | “Only Avishka or the account owner (recommended)” |

Avishka and designated reviewers define/update component lists. Only Avishka may appoint/remove reviewers. Ordinary account management grants none of these reviewer capabilities; it does not grant appointment, exception approval or hold-release authority.

Desktop and phone outgoing, return and transfer checks require at least one clear overview photo of the kit and included parts, plus a recorded answer/check status for every expected component. Extra photos are optional; separate photos per component are unnecessary. An incomplete required photo/checklist needs an explicit reviewer-approved exception with a reason, verified approval actor and Entry Time. Preserve exactly which evidence or answers are missing/incomplete; an exception never fabricates a complete check.

Record the physical return and a Review Hold for missing/damaged parts or incomplete required evidence. The hold blocks reassignment. Avishka or a designated reviewer must explicitly decide to release it after completeness/usability is restored or by accepting it as-is with a recorded reason and condition. Retain the verified decision actor and Entry Time alongside the original return evidence. Exception approval, later evidence, checklist edits and corrections never automatically clear the hold.

Any verified signed-in staff member may append a correction with a reason and trusted actor/Entry Time. Preserve original photos/checklist answers and all prior versions. Correction permission grants no reviewer appointment, exception approval or hold-release right. Keep completed photos, checklists, reviewer decisions and corrections indefinitely, including after kit retirement; no automatic expiry or deletion of original history.

## Protected accounts and trusted identity

Only Avishka or the verified owner of the target protected account may reset its password, disable it or delete it. This is a narrow exception for Avishka/designated-reviewer accounts; ordinary signed-in staff account management for other accounts is unchanged. General management, name/email recreation, user_metadata, display names, isAdmin flags and adminEmails cannot grant reviewer authority or provide a password-reset bypass.

Trusted authority must bind to the verified provider issuer plus immutable subject. Fail closed when the trusted runtime principal is not configured. The coordinator's **private configuration confirmation of 6 November 2026** closes the identity criterion: a GET-only lookup matched exactly one existing live-app account and the trusted issuer/subject were retained outside the repository. This confirmation reference publishes no raw email, subject, issuer URL, private storage path, value or identity hash. No lookup is repeated here and no production account, role or configuration is changed by this documentation.

The live identity is production configuration and must never be reused for automated tests. Future implementation uses uniquely owned real disposable account/issuer/subject fixtures. No remaining Ticket 20 policy or identity blocker is inferred.

All seven policy answers and private identity confirmation are reconciled in the [specification](../../specs/vehicle-and-asset-management.md), [glossary](../../../GLOSSARY.md) and [future testing scope](../../specs/testing-strategy.md). Ticket 20 is decision-complete locally; the local count across lanes is **18/33**, while the checked root count remains **17/33** pending coordinator integration. Ticket 21 is ready for implementation with its acceptance criteria unchecked. Decision completion is not software acceptance. The coordinator owns checked documentation integration; the earlier partial checkpoint and its evidence remain retained.

## Acceptance criteria

- [x] Confirm component-list ownership/setup and what completes a check, including incomplete-check exceptions and the desktop/phone handover and return interaction. Recorded above; implementation is separate.
- [x] Identify Avishka's trusted account and how designated reviewers are appointed; do not infer reviewer rights from ordinary account-management access. Appointment/removal is Avishka-only; identity is closed by the coordinator’s private configuration confirmation of 6 November 2026. Trusted issuer/immutable subject and protected-account lifecycle restrictions are required for implementation.
- [x] Confirm hold-release criteria, correction authority, required audit details and evidence retention. Explicit reviewer release includes reasoned acceptance as-is with condition; reasoned staff corrections remain separate; retention is indefinite.
- [x] Preserve at least one clear kit-and-parts overview photo, optional extra images and the parts checklist; separate photographs per component remain unnecessary. Preserved as requirements.
- [x] Preserve the physical return with a hold for missing/damaged parts, block reassignment, and keep original snapshots accessible after corrections. Preserved as requirements.
- [x] Record all seven policy decisions and the private identity confirmation reference in the specification without publishing private identity.

## Blocked by

None — all seven policy answers and private identity confirmation are recorded. Ticket 21’s decision prerequisite is satisfied locally; checked root integration/release belongs to the coordinator. No implementation acceptance is claimed.
