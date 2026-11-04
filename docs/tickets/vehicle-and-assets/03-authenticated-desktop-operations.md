# 03: Enforce sign-in at every protected desktop operation

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** User stories 54; Review: ipc-authentication.

## What to build

Protect inventory, photo, import and export actions before sign-in, after sign-out and when a session expires.

## Acceptance criteria

- [ ] Validate the session and trusted Electron sender at the main-process boundary for protected reads and writes; the renderer's Auth Gate is not authorization.
- [ ] Anonymous, expired, disabled/invalid-session and signed-out callers cannot read protected data, change inventory, import photos, import workbooks or export protected information.
- [ ] A valid signed-in desktop user can still complete the existing inventory and photo/export journeys.
- [ ] Invalidate session authorization on sign-out and reject caller-controlled identity or sender impersonation.
- [ ] Maintain synchronized shared/preload contracts where signatures change; preserve the intentional existing policy that signed-in users can manage accounts.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Start with an unauthenticated real IPC call that currently succeeds, then make the complete sign-in/action/sign-out journey pass. Mutation checks must catch a removed session or sender guard.

## Blocked by

- 01 — Run existing inventory journeys in a guarded disposable environment.
