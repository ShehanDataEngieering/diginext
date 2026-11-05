# 03: Enforce sign-in at every protected desktop operation

**Status:** Complete locally — checked and reviewed; integrated into `feat/new-requirements`. Publication is outside this request.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 54; Review: ipc-authentication.

## What to build

Protect inventory, photo, import and export actions before sign-in, after sign-out and when a session expires.

## Acceptance criteria

- [x] Validate the session and trusted Electron sender at the main-process boundary for protected reads and writes; the renderer's Auth Gate is not authorization.
- [x] Anonymous, expired, disabled/invalid-session and signed-out callers cannot read protected data, change inventory, import photos, import workbooks or export protected information.
- [x] A valid signed-in desktop user can still complete the existing inventory and photo/export journeys.
- [x] Invalidate session authorization on sign-out and reject caller-controlled identity or sender impersonation.
- [x] Maintain synchronized shared/preload contracts where signatures change; preserve the intentional existing policy that signed-in users can manage accounts.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Start with an unauthenticated real IPC call that currently succeeds, then make the complete sign-in/action/sign-out journey pass. Mutation checks must catch a removed session or sender guard.

## Blocked by

- 01 — Run existing inventory journeys in a guarded disposable environment.

## Local implementation

See [native authorization, mutation scope, connection correction and review evidence](../../implementation/ticket-03-evidence.md). No GitHub issue has been published.

Implementation branch: `feat/ticket-03-authenticated-ipc`; commit: `5148b5214df574d181ab2124b41915423cb58154`. Full staged-tree preflight passed. The twelve native authorization cases and twelve critical-rule mutants passed, plus the separate pool-retention mutation and prior regression scopes.
