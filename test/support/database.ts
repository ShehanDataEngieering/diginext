import { randomUUID } from 'node:crypto'
import { PostgresAdapter } from '../../src/main/db/postgresAdapter'
import { loadTestEnvironment } from './environment'
import { recordFixture } from './fixtures'

/** Creates and later drops only a schema this invocation successfully created. */
export async function createTestDatabase() {
  const values = loadTestEnvironment()
  const schema = `diginext_test_${randomUUID().replaceAll('-', '')}`
  const url = new URL(values.POSTGRES_CONNECTION_STRING)
  url.searchParams.set('options', `-c search_path=${schema}`)
  const db = new PostgresAdapter(url.toString())
  let created = false
  let ownership: ReturnType<typeof recordFixture> | undefined
  const cleanup = async (): Promise<void> => {
    try {
      if (created) {
        await db.exec(`DROP SCHEMA ${schema} CASCADE`)
        created = false
        ownership?.forget()
      }
    } finally { await db.close() }
  }
  try {
    const path = await db.queryOne("SELECT current_setting('search_path') AS path")
    if (path?.path !== schema) throw new Error('[disposable-test] Session pooler did not preserve test search_path; no schema created.')
    await db.exec(`CREATE SCHEMA ${schema}`)
    created = true
    ownership = recordFixture({ kind: 'schema', id: schema, projectRef: values.DIGINEXT_TEST_PROJECT_REF })
    if ((await db.queryOne('SELECT current_schema() AS schema'))?.schema !== schema) {
      throw new Error('[disposable-test] Test schema is not active.')
    }
    return { db, schema, manifestPath: ownership.path, connectionString: url.toString(), cleanup }
  } catch (error) { await cleanup(); throw error }
}
