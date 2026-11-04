import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

function refused(entry: string, config?: Record<string, string>, production?: Record<string, string>, legacyOverride?: Record<string, string>, selectConfig = true): void {
  const directory = mkdtempSync(join(tmpdir(), 'diginext-rejected-'))
  try {
    const marker = join(directory, 'network-attempt')
    const probe = join(directory, 'probe.cjs')
    writeFileSync(probe, `const fs=require('node:fs'); const originalConnect=require('node:net').Socket.prototype.connect; const reject=()=>{fs.writeFileSync(${JSON.stringify(marker)},'attempt'); process.exit(97);}; require('node:net').Socket.prototype.connect=function(...args){ const options=Array.isArray(args[0])?args[0][0]:args[0]; if ((typeof options==='string'&&options.startsWith('/')) || options?.path) return originalConnect.apply(this,args); return reject(); }; globalThis.fetch=reject;`)
    const legacy = {
      DATABASE_TYPE: 'postgres', POSTGRES_CONNECTION_STRING: 'postgresql://postgres:synthetic@127.0.0.1:1/postgres',
      SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-server',
      VITE_SUPABASE_URL: 'http://127.0.0.1:1', VITE_SUPABASE_ANON_KEY: 'synthetic-public'
    }
    const writeConfig = (name: string, values: Record<string,string>) => writeFileSync(join(directory,name), Object.entries(values).map(([k,v])=>`${k}=${JSON.stringify(v.replaceAll('__DIRECTORY__', directory))}`).join('\n'), { mode: 0o600 })
    writeConfig('.env', legacyOverride ?? legacy)
    if (config) writeConfig('.env.test.local', config)
    if (production) writeConfig('.env.production.local', production)
    const result = spawnSync(process.execPath, ['--require', probe, '--import', require.resolve('tsx'), resolve(entry)], {
      cwd: directory,
      env: { PATH: process.env.PATH, ...(config && selectConfig ? { DIGINEXT_TEST_CONFIG: join(directory,'.env.test.local') } : {}) },
      encoding: 'utf8', timeout: 15_000
    })
    assert.equal(result.error, undefined, 'guard process must terminate normally')
    assert.notEqual(result.status, 0, 'rejected test setup must fail')
    assert.equal(existsSync(marker), false, 'rejected setup must not attempt DB, Auth, Storage or mail network operations')
    assert.match(`${result.stdout}${result.stderr}`, /\[disposable-test\]/, 'rejection must identify the disposable configuration guard')
  } finally { rmSync(directory, { recursive: true, force: true }) }
}

test('inventory integration refuses implicit legacy credentials before a network operation', () => {
  refused('test/integration/unitFlows.ts')
})

test('explicit but unrecognized targets are rejected before setup', () => {
  refused('test/support/checkEnvironment.ts', {
    DIGINEXT_TEST_PROJECT_REF: 'unrecognized-project', DIGINEXT_TEST_DISPOSABLE: 'true',
    DATABASE_TYPE: 'postgres',
    POSTGRES_CONNECTION_STRING: 'postgresql://postgres.unrecognized-project:synthetic@aws-0-test.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=synthetic-certificate',
    SUPABASE_URL: 'https://unrecognized-project.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-server',
    VITE_SUPABASE_URL: 'https://unrecognized-project.supabase.co', VITE_SUPABASE_ANON_KEY: 'synthetic-public'
  })
})

test('a recognized project cannot smuggle a different database or API target', () => {
  refused('test/integration/unitFlows.ts', {
    DIGINEXT_TEST_PROJECT_REF: 'xgkdjutxcopdxrpmzrzo', DIGINEXT_TEST_DISPOSABLE: 'true',
    DATABASE_TYPE: 'postgres', POSTGRES_CONNECTION_STRING: 'postgresql://postgres:synthetic@127.0.0.1:1/postgres',
    SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-server',
    VITE_SUPABASE_URL: 'http://127.0.0.1:1', VITE_SUPABASE_ANON_KEY: 'synthetic-public'
  })
})

const recognized = {
  DIGINEXT_TEST_PROJECT_REF: 'xgkdjutxcopdxrpmzrzo', DIGINEXT_TEST_DISPOSABLE: 'true', DATABASE_TYPE: 'postgres',
  POSTGRES_CONNECTION_STRING: 'postgresql://postgres.xgkdjutxcopdxrpmzrzo:synthetic@aws-0-test.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=synthetic-certificate',
  SUPABASE_URL: 'https://xgkdjutxcopdxrpmzrzo.supabase.co', VITE_SUPABASE_URL: 'https://xgkdjutxcopdxrpmzrzo.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-server', VITE_SUPABASE_ANON_KEY: 'synthetic-public'
}

test('disposable setup refuses missing consent, credentials, unsafe TLS and inherited seed input', () => {
  const unsafe: Record<string, string>[] = [
    { DIGINEXT_TEST_DISPOSABLE: '' }, { DATABASE_TYPE: 'sqlite' },
    { SUPABASE_URL: 'https://production.invalid' }, { VITE_SUPABASE_URL: 'https://production.invalid' },
    { POSTGRES_CONNECTION_STRING: recognized.POSTGRES_CONNECTION_STRING.replace('postgres.xgkdjutxcopdxrpmzrzo', 'postgres.production') },
    { SUPABASE_SERVICE_ROLE_KEY: '' }, { VITE_SUPABASE_ANON_KEY: '' },
    { SEED_XLSX_PATH: '/production-inventory.xlsx' },
    { POSTGRES_CONNECTION_STRING: recognized.POSTGRES_CONNECTION_STRING.replace('verify-full', 'require') },
    { POSTGRES_CONNECTION_STRING: `${recognized.POSTGRES_CONNECTION_STRING}&host=production.invalid` }
  ]
  for (const overrides of unsafe) refused('test/support/checkEnvironment.ts', { ...recognized, ...overrides })
})

test('every legacy service-backed test refuses implicit credentials', () => {
  for (const entry of ['importGuards', 'exportPhotosAuth', 'userManagement']) refused(`test/integration/${entry}.ts`)
})

test('Electron test-mode startup rejects unrecognized service targets', () => {
  refused('test/support/checkRuntimeEnvironment.ts', { ...recognized, DIGINEXT_TEST_PROJECT_REF: 'production-target',
    DIGINEXT_TEST_SCHEMA: 'diginext_test_00000000000000000000000000000000',
    DIGINEXT_TEST_PROFILE_DIRECTORY: '__DIRECTORY__', DIGINEXT_TEST_DOCUMENTS_DIRECTORY: '__DIRECTORY__' })
})

test('Electron test-mode refuses missing schema and private profile isolation', () => {
  refused('test/support/checkRuntimeEnvironment.ts', recognized)
})

test('a reviewed target that is also configured as production is rejected', () => {
  refused('test/support/checkEnvironment.ts', recognized, recognized)
})

test('legacy settings cannot select themselves even if they resemble disposable credentials', () => {
  refused('test/support/checkEnvironment.ts', undefined, undefined, recognized)
})

test('the local test file requires explicit selection even with recognized disposable credentials', () => {
  refused('test/support/checkEnvironment.ts', recognized, undefined, undefined, false)
})
