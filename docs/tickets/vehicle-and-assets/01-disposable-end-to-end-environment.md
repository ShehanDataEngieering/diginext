# 01: Run existing inventory journeys in a guarded disposable environment

**Status:** Implemented locally — final staged preflight and integration pending. Publication is outside this request.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Cross-cutting delivery and verification.

## What to build

Run a repeatable signed-in desktop inventory journey against disposable services, with protection against accidentally using production.

## Acceptance criteria

- [x] Require explicit disposable test credentials/targets and fail closed for missing, unrecognized or production configuration before schema creation, deletes, Auth writes, Storage uploads or outbound mail; do not rely only on a test schema name.
- [x] An automated journey signs in, views the dashboard, creates a test Item Unit, assigns it to a test Project and reads the result through the real desktop IPC/application boundary.
- [x] Use actual application operations and disposable persistence; isolate external time, mail and deliberate storage failures only at their public boundaries.
- [x] Choose and document the desktop end-to-end and mutation tools, test credential provisioning and cleanup procedure without purchasing services or treating the existing sample mutations as app-wide coverage.
- [x] Prove that rejected configuration makes no destructive setup calls, and keep generated fixtures and credentials out of published artifacts.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Use a failing guard/journey check first. Mutation checks must catch bypassing the target guard or accepting an unsuccessful save; record the scope and any environment limitations.

## Blocked by

None (can start immediately; decision tickets require the client/setup answer).

## Local implementation

See [behaviour, validation, scoped mutations and review evidence](../../implementation/ticket-01-evidence.md) and [setup/recovery instructions](../../implementation/disposable-testing.md). No GitHub issue has been published.
