import { randomUUID } from 'node:crypto'
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

type Fixture = { kind: 'schema' | 'auth' | 'auth-intent' | 'photo'; id: string; projectRef: string; email?: string }

/** Credential-free ownership records survive interruption; recovery requires explicit paths. */
export function recordFixture(fixture: Fixture): { path: string; forget: () => void } {
  const directory = process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve('output/testing/fixtures')
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const path = join(directory, `${randomUUID()}.json`)
  writeFileSync(path, JSON.stringify({ ...fixture, createdAt: new Date().toISOString() }), { mode: 0o600, flag: 'wx' })
  return { path, forget: () => unlinkSync(path) }
}
