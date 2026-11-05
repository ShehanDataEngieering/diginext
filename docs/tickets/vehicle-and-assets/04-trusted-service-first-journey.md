# 04: Serve a signed-in dashboard through a trusted backend

**Status:** Complete locally — implemented, validated and reviewed on 5 November 2026; not published to GitHub.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Interview Q26; Review: credential-packaging.

## What to build

Open the dashboard from the desktop using the existing staff identity while the database and privileged credentials remain behind a trusted service.

## Acceptance criteria

- [x] Choose and record the service/hosting, authentication and database-access approach, including the compatible expansion path for remaining desktop workflows.
- [x] The real desktop dashboard reads through its existing main/preload boundary to the authenticated service and disposable PostgreSQL data.
- [x] Reject absent/invalid identities at the service even when a caller bypasses desktop controls; do not send database or service-role credentials to renderer or phone code.
- [x] Return actionable service-unavailable/authentication errors without reporting successful data loads or writes.
- [x] Keep unmigrated desktop workflows working during this expansion; do not remove their runtime configuration before the migration/contract tickets complete.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Local implementation

Branch `feat/ticket-04-trusted-dashboard`, service `cb6810ec177e4b618d6960cff12f552a775bbfbe` and message follow-up `c16af3a53bbe9630c97b7eb8d5479bb473dd47b3`, integrated into `feat/new-requirements`. [Evidence](../../implementation/ticket-04-evidence.md) records six native journeys, four HTTP/startup cases, twelve killed service mutants, twelve rechecked authorization mutants, full regression checks and both review axes. Hosting is selected and documented; no deployment or public-only installer is claimed.

## Testing notes

Verify a real desktop-to-service-to-test-database dashboard journey and a direct unauthorized service request. Mutate service authentication and failed-response handling.

## Blocked by

- 03 — Enforce sign-in at every protected desktop operation.
