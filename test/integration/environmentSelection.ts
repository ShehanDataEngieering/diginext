import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const loader: typeof import('../../src/main/config/trustedEnvironment') = require(
  process.env.DIGINEXT_ENVIRONMENT_MODULE ?? resolve('src/main/config/trustedEnvironment.ts')
)
const renderer = require('../../src/main/config/environment') as typeof import('../../src/main/config/environment')

function settings(ref: string): Record<string, string> {
  return {
    DIGINEXT_DEV_PROJECT_REF: ref,
    DATABASE_TYPE: 'postgres',
    POSTGRES_CONNECTION_STRING: `postgresql://postgres.${ref}:test-only@aws-0-test.pooler.supabase.com:5432/postgres`,
    SUPABASE_URL: `https://${ref}.supabase.co`,
    VITE_SUPABASE_URL: `https://${ref}.supabase.co`,
    VITE_SUPABASE_ANON_KEY: `${ref}-public-test-key`,
    DIGINEXT_SERVICE_URL: 'https://service.example.invalid',
    SUPABASE_SERVICE_ROLE_KEY: `${ref}-server-test-key`,
    SEED_XLSX_PATH: ''
  }
}

function writeSettings(file: string, values: Record<string, string>): void {
  writeFileSync(file, Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n'))
}

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'diginext-environment-'))
  const resources = join(directory, 'resources')
  mkdirSync(resources)
  const dev = settings('development-test')
  const prod = settings('production-test')
  writeSettings(join(directory, '.env.development.local'), dev)
  writeSettings(join(directory, '.env.production.local'), prod)
  writeSettings(join(directory, '.env'), settings('legacy-trap'))
  writeSettings(join(resources, '.env'), settings('packaged-production-test'))
  return { directory, resources, dev, prod }
}

test('development uses its own file despite inherited and legacy production settings', () => {
  const f = fixture()
  try {
    const environment: NodeJS.ProcessEnv = { ...f.prod, SEED_XLSX_PATH: '/production-inventory.xlsx' }
    loader.loadTrustedRuntimeEnvironment({ mode: 'development', packaged: false, projectDirectory: f.directory, resourcesDirectory: f.resources, environment })
    assert.equal(environment.POSTGRES_CONNECTION_STRING, f.dev.POSTGRES_CONNECTION_STRING)
    assert.equal(environment.SUPABASE_URL, f.dev.SUPABASE_URL)
    assert.equal(environment.VITE_SUPABASE_ANON_KEY, f.dev.VITE_SUPABASE_ANON_KEY)
    assert.equal(environment.SUPABASE_SERVICE_ROLE_KEY, f.dev.SUPABASE_SERVICE_ROLE_KEY)
    assert.equal(environment.SEED_XLSX_PATH, '')
  } finally { rmSync(f.directory, { recursive: true, force: true }) }
})

test('incomplete development settings fail before inheriting production credentials', () => {
  const f = fixture()
  try {
    writeSettings(join(f.directory, '.env.development.local'), { ...f.dev, VITE_SUPABASE_ANON_KEY: '' })
    const environment = { ...f.prod }
    assert.throws(() => loader.loadTrustedRuntimeEnvironment({ mode: 'development', packaged: false, projectDirectory: f.directory, resourcesDirectory: f.resources, environment }))
    assert.equal(environment.POSTGRES_CONNECTION_STRING, f.prod.POSTGRES_CONNECTION_STRING)
  } finally { rmSync(f.directory, { recursive: true, force: true }) }
})

test('development refuses mixed database and API project identities', () => {
  const f = fixture()
  try {
    const cases: Record<string, string>[] = [
      { POSTGRES_CONNECTION_STRING: f.prod.POSTGRES_CONNECTION_STRING },
      { VITE_SUPABASE_URL: f.prod.VITE_SUPABASE_URL },
      { SUPABASE_URL: f.prod.SUPABASE_URL },
      { DIGINEXT_DEV_PROJECT_REF: '' }
    ]
    for (const overrides of cases) {
      writeSettings(join(f.directory, '.env.development.local'), { ...f.dev, ...overrides })
      assert.throws(() => loader.loadTrustedRuntimeEnvironment({ mode: 'development', packaged: false, projectDirectory: f.directory, resourcesDirectory: f.resources, environment: {} }))
    }
  } finally { rmSync(f.directory, { recursive: true, force: true }) }
})

test('copying the production project into the development file is refused', () => {
  const f = fixture()
  try {
    writeSettings(join(f.directory, '.env.development.local'), f.prod)
    assert.throws(() => loader.loadTrustedRuntimeEnvironment({ mode: 'development', packaged: false, projectDirectory: f.directory, resourcesDirectory: f.resources, environment: {} }))
  } finally { rmSync(f.directory, { recursive: true, force: true }) }
})

test('an omitted development seed cannot inherit a production inventory path', () => {
  const f = fixture()
  try {
    const dev = { ...f.dev }
    delete dev.SEED_XLSX_PATH
    writeSettings(join(f.directory, '.env.development.local'), dev)
    const environment = { SEED_XLSX_PATH: '/production-inventory.xlsx' }
    loader.loadTrustedRuntimeEnvironment({ mode: 'development', packaged: false, projectDirectory: f.directory, resourcesDirectory: f.resources, environment })
    assert.equal(environment.SEED_XLSX_PATH, '')
  } finally { rmSync(f.directory, { recursive: true, force: true }) }
})

test('selected service settings cannot inherit an unrelated production service origin', () => {
  const f = fixture()
  try {
    for (const mode of ['development', 'production']) {
      const selected = mode === 'development' ? f.dev : f.prod
      delete selected.DIGINEXT_SERVICE_URL
      writeSettings(join(f.directory, `.env.${mode}.local`), selected)
      const environment: NodeJS.ProcessEnv = { DIGINEXT_SERVICE_URL: 'https://production-service.invalid' }
      loader.loadTrustedRuntimeEnvironment({ mode, packaged: false, projectDirectory: f.directory, resourcesDirectory: f.resources, environment })
      assert.equal(environment.DIGINEXT_SERVICE_URL, mode === 'development' ? 'http://127.0.0.1:3210' : '',
        'a selected environment must not inherit an unrelated production service origin')
    }
    writeSettings(join(f.directory, '.env.development.local'), { ...f.dev, DIGINEXT_SERVICE_URL: 'http://127.0.0.1:4321' })
    const environment: NodeJS.ProcessEnv = {}
    loader.loadTrustedRuntimeEnvironment({ mode: 'development', packaged: false, projectDirectory: f.directory, resourcesDirectory: f.resources, environment })
    assert.equal(environment.DIGINEXT_SERVICE_URL, 'http://127.0.0.1:4321')
  } finally { rmSync(f.directory, { recursive: true, force: true }) }
})

test('production uses its own project file or packaged resources, never development', () => {
  const f = fixture()
  try {
    for (const packaged of [false, true]) {
      const environment = { ...f.dev }
      loader.loadTrustedRuntimeEnvironment({ mode: 'production', packaged, projectDirectory: f.directory, resourcesDirectory: f.resources, environment })
      const expected = packaged ? settings('packaged-production-test') : f.prod
      assert.equal(environment.POSTGRES_CONNECTION_STRING, expected.POSTGRES_CONNECTION_STRING)
      assert.equal(environment.VITE_SUPABASE_ANON_KEY, expected.VITE_SUPABASE_ANON_KEY)
    }
  } finally { rmSync(f.directory, { recursive: true, force: true }) }
})

test('renderer configuration selects the same mode and contains only public settings', () => {
  const f = fixture()
  try {
    for (const mode of ['development', 'production']) {
      const values = renderer.readRendererEnvironment(mode, f.directory)
      const expected = mode === 'development' ? f.dev : f.prod
      assert.deepEqual(values, { VITE_SUPABASE_URL: expected.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: expected.VITE_SUPABASE_ANON_KEY })
    }
  } finally { rmSync(f.directory, { recursive: true, force: true }) }
})

test('test renderer build follows the explicitly selected guarded file instead of repository settings', () => {
  const f = fixture()
  const previous = process.env.DIGINEXT_TEST_CONFIG
  try {
    const selected = {
      ...settings('xgkdjutxcopdxrpmzrzo'), DIGINEXT_SERVICE_URL: 'http://127.0.0.1:3210',
      DIGINEXT_TEST_PROJECT_REF: 'xgkdjutxcopdxrpmzrzo', DIGINEXT_TEST_DISPOSABLE: 'true',
      POSTGRES_CONNECTION_STRING: 'postgresql://postgres.xgkdjutxcopdxrpmzrzo:synthetic@aws-0-test.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=synthetic-certificate'
    }
    writeSettings(join(f.directory, '.env.test.local'), f.prod)
    const explicitFile = join(f.directory, 'explicit-test-config')
    writeSettings(explicitFile, selected)
    process.env.DIGINEXT_TEST_CONFIG = explicitFile
    assert.deepEqual(renderer.readRendererEnvironment('test', f.directory), {
      VITE_SUPABASE_URL: 'https://xgkdjutxcopdxrpmzrzo.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'xgkdjutxcopdxrpmzrzo-public-test-key'
    })
  } finally {
    if (previous === undefined) delete process.env.DIGINEXT_TEST_CONFIG
    else process.env.DIGINEXT_TEST_CONFIG = previous
    rmSync(f.directory, { recursive: true, force: true })
  }
})
