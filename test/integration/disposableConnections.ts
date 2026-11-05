import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from 'pg'
import { createTestDatabase } from '../support/database'
import { loadTestEnvironment } from '../support/environment'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createItem, listItems } from '../../src/main/db/repositories/items'

test('successive disposable inventories stay isolated without retaining a backend per schema', async () => {
  const values = loadTestEnvironment()
  const audit = new Client({ connectionString: values.POSTGRES_CONNECTION_STRING, connectionTimeoutMillis: 10_000 })
  const ownedBackends = new Map<string, { pid: number; started: string }>()
  await audit.connect()
  try {
    for (const name of ['First inventory', 'Second inventory', 'Third inventory', 'Fourth inventory']) {
      const fixture = await createTestDatabase()
      try {
        await upgradePostgresDatabase(fixture.db)
        assert.deepEqual(await listItems(fixture.db), [], 'each new inventory starts empty')
        await createItem(fixture.db, { category: 'Test', name, initialStock: 0 })
        assert.deepEqual((await listItems(fixture.db)).map((item) => item.name), [name])
        const backend = await fixture.db.queryOne('SELECT pid, backend_start::text AS started FROM pg_catalog.pg_stat_activity WHERE pid = pg_backend_pid()')
        assert.ok(backend)
        const owned = { pid: Number(backend.pid), started: String(backend.started) }
        ownedBackends.set(`${owned.pid}/${owned.started}`, owned)
      } finally { await fixture.cleanup() }
    }
    // Infrastructure observation uses only identities captured from this run's own connections.
    const parameters = [...ownedBackends.values()].flatMap(({ pid, started }) => [pid, started])
    const predicates = [...ownedBackends.values()].map((_, index) => `(pid = $${index * 2 + 1} AND backend_start = $${index * 2 + 2}::timestamptz)`)
    const result = await audit.query(`SELECT count(*)::int AS remaining FROM pg_catalog.pg_stat_activity WHERE ${predicates.join(' OR ')}`, parameters)
    assert.ok(result.rows[0].remaining <= 1, 'closed disposable inventories must not leave a different warm backend for every schema')
  } finally { await audit.end() }
})
