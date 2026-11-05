# 08: Move account-management actions behind the service

**Status:** Complete locally and checked into `feat/new-requirements`, including the account/vehicle composition. See [original evidence](../../implementation/ticket-08-evidence.md) and [combined evidence](../../implementation/ticket-08-15-composition.md).
**Type:** Implementation.
**Proposed triage:** complete locally; checked integration complete.
**Coverage:** Interview Q26; Review: credential-packaging.

## What to build

Manage existing staff accounts from Settings without packaging privileged Auth credentials.

## Acceptance criteria

- [x] Existing signed-in staff can list/create/disable/re-enable/delete users and set passwords through authenticated server operations as currently intended.
- [x] Retain last-account and other existing protection rules and reject unsigned callers at the actual service boundary.
- [x] Do not introduce an unrequested global admin-only policy; future reviewer and renewal capabilities remain separate designations.
- [x] Keep passwords, privileged keys and raw configuration out of client responses, logs and ticket artifacts.
- [x] Verify account actions against disposable identities; do not operate on production staff accounts.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Exercise a signed-in Settings account lifecycle and denied anonymous calls. Mutate session checks and the existing last-account protection.

## Blocked by

- 04 — Serve a signed-in dashboard through a trusted backend.
