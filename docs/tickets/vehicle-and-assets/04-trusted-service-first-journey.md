# 04: Serve a signed-in dashboard through a trusted backend

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Interview Q26; Review: credential-packaging.

## What to build

Open the dashboard from the desktop using the existing staff identity while the database and privileged credentials remain behind a trusted service.

## Acceptance criteria

- [ ] Choose and record the service/hosting, authentication and database-access approach, including the compatible expansion path for remaining desktop workflows.
- [ ] The real desktop dashboard reads through its existing main/preload boundary to the authenticated service and disposable PostgreSQL data.
- [ ] Reject absent/invalid identities at the service even when a caller bypasses desktop controls; do not send database or service-role credentials to renderer or phone code.
- [ ] Return actionable service-unavailable/authentication errors without reporting successful data loads or writes.
- [ ] Keep unmigrated desktop workflows working during this expansion; do not remove their runtime configuration before the migration/contract tickets complete.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Verify a real desktop-to-service-to-test-database dashboard journey and a direct unauthorized service request. Mutate service authentication and failed-response handling.

## Blocked by

- 03 — Enforce sign-in at every protected desktop operation.
