import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { assertDisposableTarget, readDisposableEnvironment } from './disposableEnvironment'
import { parse } from 'dotenv'

interface EnvironmentOptions {
  mode: string
  packaged: boolean
  projectDirectory: string
  resourcesDirectory: string
  environment?: NodeJS.ProcessEnv
}

export function loadRuntimeEnvironment(options: EnvironmentOptions): void {
  const filename = options.packaged
    ? join(options.resourcesDirectory, '.env')
    : join(options.projectDirectory, `.env.${options.mode}.local`)
  const values = parse(readFileSync(filename))
  const required = [
    'DATABASE_TYPE',
    'POSTGRES_CONNECTION_STRING',
    'SUPABASE_URL',
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY'
  ]
  const missing = required.filter((name) => !values[name]?.trim())
  if (missing.length > 0) throw new Error(`Missing settings in the selected environment file: ${missing.join(', ')}`)
  if (options.mode === 'development') {
    const ref = values.DIGINEXT_DEV_PROJECT_REF
    const expectedUrl = `https://${ref}.supabase.co`
    let database: URL
    try {
      database = new URL(values.POSTGRES_CONNECTION_STRING)
    } catch {
      throw new Error('Invalid POSTGRES_CONNECTION_STRING in development configuration.')
    }
    const databaseMatches =
      (database.username === `postgres.${ref}` && database.hostname.endsWith('.pooler.supabase.com')) ||
      database.hostname === `db.${ref}.supabase.co`
    if (!ref || !databaseMatches || values.SUPABASE_URL !== expectedUrl || values.VITE_SUPABASE_URL !== expectedUrl) {
      throw new Error('Development database and API URLs must match DIGINEXT_DEV_PROJECT_REF.')
    }
    for (const name of ['.env.production.local', '.env']) {
      const productionFile = join(options.projectDirectory, name)
      if (!existsSync(productionFile)) continue
      const production = parse(readFileSync(productionFile))
      if (production.SUPABASE_URL === values.SUPABASE_URL || production.POSTGRES_CONNECTION_STRING === values.POSTGRES_CONNECTION_STRING) {
        throw new Error('Development cannot use the configured production project.')
      }
    }
  }
  if (options.mode === 'test') {
    assertDisposableTarget(values, options.projectDirectory)
    if (!/^diginext_test_[a-f0-9]{32}$/.test(values.DIGINEXT_TEST_SCHEMA ?? '') ||
        !isAbsolute(values.DIGINEXT_TEST_PROFILE_DIRECTORY ?? '') ||
        !existsSync(values.DIGINEXT_TEST_PROFILE_DIRECTORY) ||
        !isAbsolute(values.DIGINEXT_TEST_DOCUMENTS_DIRECTORY ?? '') ||
        !existsSync(values.DIGINEXT_TEST_DOCUMENTS_DIRECTORY)) {
      throw new Error('[disposable-test] Test schema, private profile and documents directories are required.')
    }
    const database = new URL(values.POSTGRES_CONNECTION_STRING)
    database.searchParams.set('options', `-c search_path=${values.DIGINEXT_TEST_SCHEMA}`)
    values.POSTGRES_CONNECTION_STRING = database.toString()
  }
  const environment = options.environment ?? process.env
  Object.assign(environment, values)
  environment.SEED_XLSX_PATH = values.SEED_XLSX_PATH ?? ''
  environment.ADMIN_EMAILS = values.ADMIN_EMAILS ?? ''
  environment.ALLOWED_EMAILS = values.ALLOWED_EMAILS ?? ''
  environment.DIGINEXT_ENV = options.mode
}

export function readRendererEnvironment(mode: string, projectDirectory: string): Record<string, string> {
  const filename = join(projectDirectory, `.env.${mode}.local`)
  const values = mode === 'test'
    ? readDisposableEnvironment(process.env.DIGINEXT_TEST_CONFIG, projectDirectory)
    : existsSync(filename) ? parse(readFileSync(filename)) : {}
  return {
    VITE_SUPABASE_URL: values.VITE_SUPABASE_URL ?? '',
    VITE_SUPABASE_ANON_KEY: values.VITE_SUPABASE_ANON_KEY ?? ''
  }
}
