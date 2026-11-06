import { randomUUID } from 'node:crypto'
import { PostgresAdapter } from '../../src/main/db/postgresAdapter'
import { loadTestEnvironment } from './environment'
import { recordFixture } from './fixtures'

/** Creates and later drops only a schema this invocation successfully created. */
export async function createTestDatabase() {
  const values = loadTestEnvironment()
  const schema = `diginext_test_${randomUUID().replaceAll('-', '')}`
  const connectionString = values.POSTGRES_CONNECTION_STRING
  const db = new PostgresAdapter(connectionString, { schema, maxConnections: 2 })
  let created = false
  let ownership: ReturnType<typeof recordFixture> | undefined
  const cleanup = async (): Promise<void> => {
    try {
      if (created) {
        // Closing Electron may cancel HTTP while its last read is still draining.
        // PostgreSQL can select the owned DROP as a deadlock victim; its entire
        // transaction has rolled back, so retry only that exact owned schema.
        for (let attempt = 0; ; attempt++) {
          try { await db.exec(`DROP SCHEMA ${schema} CASCADE`); break }
          catch (error) {
            if (attempt >= 2 || !error || typeof error !== 'object' || !('code' in error) || error.code !== '40P01') throw error
          }
        }
        created = false
        ownership?.forget()
      }
    } finally { await db.close() }
  }
  try {
    const path = await db.queryOne("SELECT current_setting('search_path') AS path")
    if (path?.path !== schema) throw new Error('[disposable-test] Database operation did not preserve test search_path; no schema created.')
    await db.exec(`CREATE SCHEMA ${schema}`)
    created = true
    ownership = recordFixture({ kind: 'schema', id: schema, projectRef: values.DIGINEXT_TEST_PROJECT_REF })
    if ((await db.queryOne('SELECT current_schema() AS schema'))?.schema !== schema) {
      throw new Error('[disposable-test] Test schema is not active.')
    }
    return { db, schema, manifestPath: ownership.path, connectionString, cleanup }
  } catch (error) { await cleanup(); throw error }
}
