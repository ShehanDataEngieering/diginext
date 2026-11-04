# 08: Move account-management actions behind the service

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Interview Q26; Review: credential-packaging.

## What to build

Manage existing staff accounts from Settings without packaging privileged Auth credentials.

## Acceptance criteria

- [ ] Existing signed-in staff can list/create/disable/re-enable/delete users and set passwords through authenticated server operations as currently intended.
- [ ] Retain last-account and other existing protection rules and reject unsigned callers at the actual service boundary.
- [ ] Do not introduce an unrequested global admin-only policy; future reviewer and renewal capabilities remain separate designations.
- [ ] Keep passwords, privileged keys and raw configuration out of client responses, logs and ticket artifacts.
- [ ] Verify account actions against disposable identities; do not operate on production staff accounts.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Exercise a signed-in Settings account lifecycle and denied anonymous calls. Mutate session checks and the existing last-account protection.

## Blocked by

- 04 — Serve a signed-in dashboard through a trusted backend.
