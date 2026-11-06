import { existsSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { maybeSeedFromMasterInventory } from '../main/db/maybeSeed'
import { closeDb, initDb } from '../main/db/connection'
import { loadTrustedRuntimeEnvironment } from '../main/config/trustedEnvironment'
import { readDisposableEnvironment } from '../main/config/disposableEnvironment'
import { createInventoryServer } from './server'

async function start(): Promise<void> {
  const development = process.argv.includes('--development')
  const disposable = process.argv.includes('--disposable')
  if (development && disposable) throw new Error('Select one service mode.')
  if (development) {
    loadTrustedRuntimeEnvironment({ mode: 'development', packaged: false, projectDirectory: process.cwd(), resourcesDirectory: process.cwd() })
  } else if (disposable) {
    // Guard before constructing a pool, applying migrations or starting a listener.
    const values = readDisposableEnvironment(process.env.DIGINEXT_TEST_CONFIG)
    const schema = process.env.DIGINEXT_TEST_SCHEMA
    Object.assign(process.env, values, { DIGINEXT_ENV: 'test', DIGINEXT_TEST_SCHEMA: schema, SEED_XLSX_PATH: '' })
  } else {
    if (process.env.NODE_ENV !== 'production') throw new Error('Select development, disposable or hosted production mode explicitly.')
    process.env.DIGINEXT_ENV = 'production'
  }
  // File-selected modes use that project's public key, never an inherited
  // hosted-service override from another shell/session.
  if (development || disposable) process.env.SUPABASE_AUTH_KEY = process.env.VITE_SUPABASE_ANON_KEY

  const url = new URL(process.env.SUPABASE_URL ?? '')
  const key = process.env.SUPABASE_AUTH_KEY ?? process.env.VITE_SUPABASE_ANON_KEY
  const storageKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const database = new URL(process.env.POSTGRES_CONNECTION_STRING ?? '')
  const certificate = database.searchParams.get('sslrootcert') ?? ''
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || !key ||
      !storageKey || process.env.DATABASE_TYPE !== 'postgres' || database.searchParams.get('sslmode') !== 'verify-full' ||
      !isAbsolute(certificate) || !existsSync(certificate)) throw new Error('Invalid service configuration.')
  const port = Number(process.env.PORT ?? (development ? 3210 : 3000))
  if (!Number.isInteger(port) || port < (disposable ? 0 : 1) || port > 65535) throw new Error('Invalid service port.')
  const host = development || disposable ? '127.0.0.1' : '0.0.0.0'
  const db = await initDb()
  await maybeSeedFromMasterInventory(db)
  const reminderOwner = process.env.DIGINEXT_KIT_AUTHORITY_ISSUER && process.env.DIGINEXT_KIT_AUTHORITY_SUBJECT ? { issuer: process.env.DIGINEXT_KIT_AUTHORITY_ISSUER, subject: process.env.DIGINEXT_KIT_AUTHORITY_SUBJECT } : undefined
  const server = createInventoryServer({ db, reminders: reminderOwner ? {owner: reminderOwner} : undefined, kitAuthority: process.env.DIGINEXT_KIT_AUTHORITY_ISSUER && process.env.DIGINEXT_KIT_AUTHORITY_SUBJECT ? { issuer: process.env.DIGINEXT_KIT_AUTHORITY_ISSUER, subject: process.env.DIGINEXT_KIT_AUTHORITY_SUBJECT } : undefined, auth: { url: url.origin, key }, storage: { url: url.origin, key: storageKey }, accounts: { url: url.origin, key: storageKey } })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => { server.off('error', reject); resolve() })
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Service listener unavailable.')
  console.log(`Inventory service listening on http://${host}:${address.port}`)
  let closing = false
  const shutdown = (): void => {
    if (closing) return
    closing = true
    const force = setTimeout(() => server.closeAllConnections(), 10_000)
    force.unref()
    server.close(() => { clearTimeout(force); void closeDb() })
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}

void start().catch(async () => {
  // Connection/provider errors may contain configuration; never log their raw text.
  console.error(process.argv.includes('--disposable')
    ? '[disposable-test] Inventory service refused setup or could not start. Check the selected configuration and owned schema.'
    : 'Inventory service could not start. Check server configuration and database availability.')
  process.exitCode = 1
  await closeDb()
})
