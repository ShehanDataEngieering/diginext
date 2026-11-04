import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'dotenv'

/** Reviewed non-production targets. Adding a target is a source change, never a flag. */
const DISPOSABLE_PROJECT_REFS = new Set(['xgkdjutxcopdxrpmzrzo'])
const reject = (reason: string): never => { throw new Error(`[disposable-test] ${reason}`) }

export function assertDisposableTarget(values: Record<string, string>, projectDirectory = process.cwd()): void {
  const ref = values.DIGINEXT_TEST_PROJECT_REF
  if (!DISPOSABLE_PROJECT_REFS.has(ref)) {
    reject('Unrecognized disposable project. Production and arbitrary targets are refused.')
  }
  if (values.DIGINEXT_TEST_DISPOSABLE !== 'true' || values.DATABASE_TYPE !== 'postgres') {
    reject('Explicit disposable consent and DATABASE_TYPE=postgres are required.')
  }
  if (!values.SUPABASE_SERVICE_ROLE_KEY?.trim() || !values.VITE_SUPABASE_ANON_KEY?.trim()) {
    reject('Explicit disposable Auth/Storage and public client credentials are required.')
  }
  if (values.SEED_XLSX_PATH?.trim()) reject('Seeding from external inventory files is forbidden in tests.')
  const apiUrl = `https://${ref}.supabase.co`
  let database: URL
  try { database = new URL(values.POSTGRES_CONNECTION_STRING) } catch { return reject('Invalid disposable database configuration.') }
  const matchesDatabase = database.protocol === 'postgresql:' &&
    database.pathname === '/postgres' && database.port === '5432' && !!database.password &&
    ((database.hostname === `db.${ref}.supabase.co` && database.username === 'postgres') ||
      (database.hostname.endsWith('.pooler.supabase.com') && database.username === `postgres.${ref}`))
  if (!matchesDatabase || values.SUPABASE_URL !== apiUrl || values.VITE_SUPABASE_URL !== apiUrl) {
    reject('Database and both API URLs must match the reviewed disposable project.')
  }
  if (database.searchParams.get('sslmode') !== 'verify-full' || !database.searchParams.get('sslrootcert') ||
      [...database.searchParams.keys()].some((key) => !['sslmode', 'sslrootcert'].includes(key))) {
    reject('Tests require verified TLS and refuse database connection overrides.')
  }
  for (const filename of ['.env.production.local', '.env']) {
    const file = join(projectDirectory, filename)
    if (!existsSync(file)) continue
    const production = parse(readFileSync(file))
    if (production.SUPABASE_URL === apiUrl || production.VITE_SUPABASE_URL === apiUrl ||
        production.POSTGRES_CONNECTION_STRING === values.POSTGRES_CONNECTION_STRING) {
      reject('The configured production project cannot be used for tests.')
    }
  }
}

/** Explicit test selection shared by the harness and the renderer build. */
export function readDisposableEnvironment(filename: string | undefined, projectDirectory = process.cwd()): Record<string, string> {
  if (!filename) reject('Set DIGINEXT_TEST_CONFIG to an explicit disposable configuration file.')
  let values: Record<string, string>
  try { values = parse(readFileSync(filename!)) } catch { return reject('Cannot read the selected disposable configuration file.') }
  assertDisposableTarget(values, projectDirectory)
  return values
}
