import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from './environment'
import { runHeavyChild } from './heavyLease'

// Static controller: one lease for each child, no outer/nested lock.
if (!process.argv.includes('--child')) {
  const directory = mkdtempSync(resolve('output/testing/phone25-checks-'))
  for (const child of ['types', 'bundles', 'offline', 'browser']) {
    const checked = runHeavyChild({ cwd: process.cwd(), directory, name: child, args: ['--import', 'tsx', 'test/support/phoneChecks.ts', '--child', child], timeout: child === 'browser' ? 600000 : 180000,
      environment: { DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local', DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures') } })
    console.log(JSON.stringify({ child, status: checked.result.status, cleanup: checked.lease.cleanupVerified, queueWaitMs: checked.lease.queueWaitMs, log: checked.log }))
    if (checked.result.status !== 0) process.exit(1)
  }
} else {
  const values = loadTestEnvironment()
  const directory = mkdtempSync(join(tmpdir(), 'diginext25-check-'))
  const run = (command: string, args: string[], env = process.env) => execFileSync(command, args, { env, stdio: 'inherit', timeout: 540000 })
  try {
    switch (process.argv.at(-1)) {
      case 'types': run('npm', ['run', 'typecheck']); break
      case 'bundles':
        run(resolve('node_modules/.bin/electron-vite'), ['build', '--mode', 'test', '--outDir', join(directory, 'desktop')])
        run(resolve('node_modules/.bin/vite'), ['build', '--config', 'service.vite.config.ts', '--outDir', join(directory, 'service')])
        run(resolve('node_modules/.bin/vite'), ['build', '--config', 'phone.vite.config.ts', '--outDir', join(directory, 'phone')], { PATH: process.env.PATH, VITE_SUPABASE_URL: values.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: values.VITE_SUPABASE_ANON_KEY })
        break
      case 'offline': for (const name of ['test:parse', 'test:sample', 'test:env']) run('npm', ['run', name]); break
      case 'browser': run(process.execPath, ['--import', 'tsx', '--test', 'test/e2e/phone.ts']); break
      default: throw new Error('Unknown phone check child')
    }
  } finally { rmSync(directory, { recursive: true, force: true }) }
}
