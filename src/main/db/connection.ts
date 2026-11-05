import { PostgresAdapter } from './postgresAdapter'
import { getDatabaseType, getPostgresConnectionString, type DatabaseAdapter } from './adapter'
import { upgradePostgresDatabase } from './migrations/runPostgres'

let adapter: DatabaseAdapter | null = null

export async function initDb(): Promise<DatabaseAdapter> {
  if (adapter) return adapter

  const dbType = getDatabaseType()
  if (dbType !== 'postgres') {
    throw new Error('Only DATABASE_TYPE=postgres is supported. Set POSTGRES_CONNECTION_STRING in .env')
  }

  const testMode = process.env.DIGINEXT_ENV === 'test'
  const testSchema = testMode ? process.env.DIGINEXT_TEST_SCHEMA : undefined
  if (testMode && !/^diginext_test_[a-f0-9]{32}$/.test(testSchema ?? '')) {
    throw new Error('[disposable-test] Refusing database setup without an owned test schema.')
  }
  const pg = new PostgresAdapter(getPostgresConnectionString(), testSchema ? { schema: testSchema, maxConnections: 2 } : {})
  try {
    if (process.env.DIGINEXT_ENV === 'test') {
      const scope = await pg.queryOne('SELECT current_schema() AS schema')
      if (!/^diginext_test_[a-f0-9]{32}$/.test(process.env.DIGINEXT_TEST_SCHEMA ?? '') ||
          scope?.schema !== process.env.DIGINEXT_TEST_SCHEMA) {
        throw new Error('[disposable-test] Refusing schema setup outside the owned test schema.')
      }
    }
    await upgradePostgresDatabase(pg)
    adapter = pg
    return pg
  } catch (error) {
    await pg.close()
    throw error
  }
}

export function getDb(): DatabaseAdapter {
  if (!adapter) throw new Error('Database not initialized — call initDb() first')
  return adapter
}

export async function closeDb(): Promise<void> {
  if (adapter) {
    await adapter.close()
    adapter = null
  }
}
