# Ticket 02 implementation evidence

Branch: `feat/ticket-02-versioned-upgrades`. Baseline: `8f6b267c7936ab9cb076b34f7f5011175311dec8`. Implementation commit: `9683f54c68af4bb26de93f05492f3159588db3fc`; integrated into `feat/new-requirements`.

## Behaviour and migration history

Startup now runs pending PostgreSQL migrations with their ledger writes in one transaction. A database/schema advisory transaction lock serializes concurrent upgrade operations. A failed upgrade closes its startup pool, rolls back schema/data changes and leaves no falsely recorded version; retry can complete normally.

The historical SQLite version-1 migration body and the released PostgreSQL `schema.ts` SQL remain unchanged. New version 2 reconciles that frozen PostgreSQL baseline once. An existing version-1 record retains its original identity and gains version 2. A fresh database records only the version it actually executed, version 2; missing historical execution is not invented. Later schema changes append a new migration to `src/main/db/migrations/index.ts`.

## Red and green evidence

- An existing inventory's restart regenerated deleted legacy gallery metadata before the change. Recording/skipping the applied reconciliation made the public startup check pass.
- A PostgreSQL constraint rejected the new version record after migration work, leaving gallery/index changes behind before transaction wrapping. The check now proves both data and DDL rollback, preservation of version 1, and successful retry.
- Two concurrent upgrade operations previously produced one rejection. The advisory lock made both complete with a single version-2 record and unchanged evidence.
- Clean initialization and restart pass without replaying the historical SQLite SQL or adding fictitious version-1 history.

## Validation and mutation scope

Use the [disposable environment instructions](disposable-testing.md), then run:

```bash
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:upgrades
DIGINEXT_TEST_CONFIG=.env.test.local xvfb-run -a npm run test:desktop:upgrades
DIGINEXT_TEST_CONFIG=.env.test.local npm run test:mutation:upgrades
```

The four public startup/upgrade checks passed against real disposable PostgreSQL. Deliberate failures use a database constraint; overlap uses a trigger confined to the owned test schema. The upgrade operation is not mocked. Migration-ledger/index queries observe infrastructure state; unit details and evidence are read through the real repository application interface.

The native journey initializes the actual released baseline with a synthetic assigned unit and recorded transfer, signs in, reads the unit/project/history through UI and IPC, completely restarts Electron, and verifies the same inventory and history. The expanded fixture passed. The existing signed-in success/rejected-save journey and guarded suites remain regression checks.

Six scoped mutants were killed: rerun an applied migration, omit its version record, remove the transaction, swallow a failed upgrade, remove startup coordination, and replay historical SQLite SQL on a clean database. The dialect candidate initially survived because its selected legacy case already had version 1; selecting the actual clean-initialization case killed it. No survivor, invalid, uncovered or timed-out selected mutant remains; there are no equivalent exclusions in this scope.

`output/testing/postgres-upgrades-mutation-report.json` records command, test selection, runtime context and a digest/map of the tested source/test/build/dependency inputs. The input-tree identity is authoritative for staged/working files; contextual Git HEAD alone does not claim to identify uncommitted code. Private settings and provider state are excluded. Reports remain generated and uncommitted. These six hand-seeded mutants are not a whole-app mutation score.

## Review and limits

Independent standards and spec agents reviewed immutable proposed tree `2d69c3a4918dc2097297972eb514f753513e00fa` against `8f6b267`. Neither found a migration correctness, architecture or scope defect. Standards requested stronger evidence provenance; a shared complete tested-input identity was added to both migration and disposable-environment mutation reports. The parent verified that small correction and reran checks. Full staged-tree preflight passed before commit, including both native journeys, guarded regression suites and all scoped mutations. Every recorded source/test/build input hash was then matched against the implementation commit.

No production upgrade, deployment, PR or push occurred. This closes the local migration-ledger finding, not the separate IPC-authentication, privileged-installer, serial-search, RLS/access-model or historical-handover findings. Earlier client releases do not acquire the new advisory lock; deployment/rollback coordination remains a release concern. Fixture recovery limits remain as documented for Ticket 01.

References: [PostgreSQL transactions](https://www.postgresql.org/docs/current/tutorial-transactions.html), [transaction advisory locks](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS).
