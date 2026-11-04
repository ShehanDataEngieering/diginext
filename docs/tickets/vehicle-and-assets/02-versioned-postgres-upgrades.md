# 02: Upgrade existing inventory through versioned PostgreSQL migrations

**Status:** Draft — breakdown and publication not yet approved.
**Type:** Implementation.
**Proposed triage:** ready-for-agent; blocking edges determine whether work may start.
**Coverage:** Review: migration-ledger.

## What to build

Start the app against an existing inventory database and upgrade it once without losing data or rerunning historical changes.

## Acceptance criteria

- [ ] Preserve released historical migrations and reconcile the current startup schema with an append-only transactional PostgreSQL migration ledger.
- [ ] A representative existing inventory survives upgrade and is visible through the normal application; restarting performs no duplicate migration or gallery backfill.
- [ ] A failed upgrade does not leave a half-applied schema or falsely recorded version.
- [ ] Prove clean initialization and upgrade from the actual legacy baseline in disposable environments; do not invent missing history or reset user data.
- [ ] Keep the app buildable and its existing read/write journeys working after the migration prefactor.
- [ ] Use one failing behaviour test followed by the smallest working vertical slice; verify outcomes through the real UI/IPC/service path and disposable persistence where applicable.
- [ ] Supply end-to-end results and a scoped mutation report for changed critical rules; resolve surviving or uncovered non-equivalent critical-rule mutants, classify timeouts separately and justify equivalent exclusions. Keep type checking and the bundle build green.

## Testing notes

Demonstrate application startup before/after upgrade. Mutate the applied-version check and transaction/failure handling and verify the public upgrade checks detect the regressions.

## Blocked by

- 01 — Run existing inventory journeys in a guarded disposable environment.
