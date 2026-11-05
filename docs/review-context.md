# Code-review context for the new requirements

Imported on 4 November 2026 from the review on ubuntu-dev:
<t3-thread://v2/6cac5888-9bd0-4539-8d92-e9c37d4d6a0d/7d8428c9-24bf-46f7-b2d4-af12d1ccaf2d>

That review audited the full repository at `96f487f3771414e1a781d9b9bd2503c9ec62564f`, the same master revision used for `feat/new-requirements`. Its work was on `feat/code-review-cleanup` in a different checkout. No remote changes have been merged or copied wholesale here.

## Findings still relevant here

| Priority | Finding | Local evidence and implication for the specification |
| --- | --- | --- |
| P1 | Installer configuration distributes privileged configuration | [electron-builder.yml](../electron-builder.yml) still copies the full production environment file. [Tickets 04](implementation/ticket-04-evidence.md), [05](implementation/ticket-05-evidence.md), [06](implementation/ticket-06-evidence.md) and the in-progress [Ticket 07](implementation/ticket-07-evidence.md) move dashboard, catalogue, project, unit, movement, private-photo, workbook and handover operations behind authentication. Ticket 08 moves account operations behind the service and main verification uses the public key; startup and full-environment packaging retain private desktop settings until Ticket 09. Complete tickets 07–09 and public-only client configuration before distributing new installers; simply removing the file now would break current startup. No production rollout has occurred. |
| P1 | Inventory IPC lacks caller authentication — resolved locally in Ticket 03 | [Ticket 03](implementation/ticket-03-evidence.md) binds sessions to the trusted app frame/document, checks every protected operation and clears authority before sign-out. Native checks also found and removed a generic preload environment bridge. No production rollout has occurred. |
| P2 | Item Unit serial search is ignored by the backend — resolved locally in Ticket 10 | [Ticket 10](implementation/ticket-10-evidence.md) routes literal human search and distinct exact identity lookup to the repository, intersects project filters and protects current results through delayed loads/actions. Six native journeys and twelve killed targeted mutants include existing Transfer Log search. No production rollout has occurred. |
| P2 | Schema setup defines no RLS policy | [Schema setup](../src/main/db/schema.ts) creates tables without enabling policies. Actual exposure depends on the live schema, Data API configuration and grants, which were not verified by that review. Resolve the access model before mobile rollout; do not claim a verified live data leak. |
| P2 | PostgreSQL changes bypass a complete version ledger — resolved locally in Ticket 02 | The reviewed baseline reran schema setup and recorded only version 1. [Ticket 02](implementation/ticket-02-evidence.md) now applies pending upgrades transactionally with a ledger and startup lock; no production rollout has occurred. |
| P2 | Completed-handover export loses unit evidence | The export handler looks up units by their current source-project assignment after closeout has moved them. Use recorded handover identities/evidence; snapshots are needed for the newly agreed historical behaviour. |

The remote review also identified duplicated stock-count synchronisation as a design concern, not a proven additional product defect.

**Important correction:** current shared types explicitly allow any signed-in user to manage accounts. An outdated admin-only comment does not make that policy a bug. The new designated-reviewer and renewal permissions must be implemented without silently changing unrelated account-management policy.

## What was and was not verified

The review reported passing type checks, a bundle build and 13 parser checks **after its own cleanup**. It also reported offline reproductions of unauthenticated IPC, ignored serial filtering and missing handover-export evidence, using real handlers/repositories with external services stubbed.

This import checked the corresponding code patterns and duplicate files in the current checkout. It did not reproduce every remote harness, inspect live production grants, prove actual credential extraction from a released installer, or run the service-backed integration suite. Current local check results belong in the implementation handoff, not inferred from the remote checkout.

Local validation on 4 November 2026, before applying any cleanup:

- Bundle build: passed.
- Offline parser checks: 13 passed, 0 failed.
- TypeScript check: failed on the existing unused `Pool` import in `migrateData.ts` and missing `better-sqlite3-multiple-ciphers` imports in `migrateToPostgres.ts` and `sqliteAdapter.ts`.
- New document links, specification sections and whitespace: passed.
- New end-to-end features and mutation suite: specified, not implemented or executed in this documentation change.

## Cleanup state

The remote review removed 30 files, then the user instructed it to discuss removals before deleting anything further. Those remote removals were reported as uncommitted and recoverable. Here, the same set was independently checked, presented for approval and then removed after the user explicitly approved it. See the [local cleanup record](cleanup-proposal.md) for the exact files, retained copies, associated changes and passing local validation.

The client PDF, existing Transfer Log search work, user-provided agent instructions, unique inventory data and historical migrations are preserved. The pre-existing deletion of `.env.example` is not part of this work.
