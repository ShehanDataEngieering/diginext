import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { runHeavyChild } from './heavyLease'
import { loadTestEnvironment } from './environment'

if (process.argv[2] === '--native-child') {
  loadTestEnvironment()
  // Never discover or connect to the human's active desktop.
  execFileSync('xvfb-run', ['-a', process.execPath, '--import', 'tsx', '--test', '--test-concurrency=1', ...process.argv.slice(process.argv.indexOf('--native-child') + 1)], { stdio: 'inherit' })
} else {
  const directory = resolve(process.argv[2])
  mkdirSync(directory, { recursive: true })
  const args = process.argv.slice(3)
  const child = runHeavyChild({ cwd: process.cwd(), directory, name: 'check', args, timeout: 600000,
    environment: { DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local',
      DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'), PATH: `/home/shehanp12/.cache/diginext-test-tools/usr/bin:${process.env.PATH}`, TZ: 'Europe/Stockholm' } })
  console.log(child.output); console.log(JSON.stringify(child.lease))
  process.exitCode = child.result.status ?? 1
}
