import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { runHeavyChild } from './heavyLease'

const name = process.argv[2]
assert.ok(name && /^[a-z0-9-]+$/.test(name), 'unique evidence name required')
const directory = resolve('output/testing/ticket28', name)
mkdirSync(directory)
const child = runHeavyChild({ cwd: process.cwd(), directory, name, args: process.argv.slice(3), timeout: 600000,
  environment: { DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local', DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'), TZ: 'Europe/Stockholm' } })
console.log(JSON.stringify({ status: child.result.status, lease: child.lease, log: child.log }))
process.exitCode = child.result.status ?? 1
