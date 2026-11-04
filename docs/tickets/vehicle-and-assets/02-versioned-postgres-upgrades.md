# 02: Upgrade existing inventory through versioned PostgreSQL migrations

**Status:** Complete locally — checked and reviewed; integrated into `feat/new-requirements`. Publication is outside this request.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Review: migration-ledger.

## What to build

Start the app against an existing inventory database and upgrade it once without losing data or rerunning historical changes.

## Acceptance criteria

- [x] Preserve released historical migrations and reconcile the current startup schema with an append-only transactional PostgreSQL migration ledger.
- [x] A representative existing inventory survives upgrade and is visible through the normal application; restarting performs no duplicate migration or gallery backfill.
- [x] A failed upgrade does not leave a half-applied schema or falsely recorded version.
- [x] Prove clean initialization and upgrade from the actual legacy baseline in disposable environments; do not invent missing history or reset user data.
- [x] Keep the app buildable and its existing read/write journeys working after the migration prefactor.
- [x] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [x] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Demonstrate application startup before/after upgrade. Mutate the applied-version check and transaction/failure handling and verify the public upgrade checks detect the regressions.

## Blocked by

- 01 — Run existing inventory journeys in a guarded disposable environment.

## Local implementation

See [migration behaviour, native restart, scoped mutations and review evidence](../../implementation/ticket-02-evidence.md). No GitHub issue has been published.

Implementation branch: `feat/ticket-02-versioned-upgrades`; commit: `9683f54c68af4bb26de93f05492f3159588db3fc`. Full staged-tree preflight passed.
