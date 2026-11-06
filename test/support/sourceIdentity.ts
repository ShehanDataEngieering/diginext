import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, sep } from 'node:path'

/** Identify tested source bytes without reading credentials or generated output. */
export function sourceIdentity() {
  const files: string[] = []
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isSymbolicLink()) throw new Error('Test source identity does not permit source symlinks.')
      if (entry.isDirectory()) walk(path)
      else if (!entry.name.startsWith('.env') && !/\.(pem|key|log|sqlite|db)$/.test(entry.name)) files.push(path)
    }
  }
  for (const directory of ['src', 'test', 'scripts']) walk(directory)
  for (const path of ['package.json', 'package-lock.json', 'electron.vite.config.ts', 'service.vite.config.ts', 'phone.vite.config.ts', 'electron-builder.yml', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'tsconfig.test.json']) {
    if (existsSync(path)) files.push(path)
  }
  const inputs = Object.fromEntries(files.sort().map((path) => [path.split(sep).join('/'), createHash('sha256').update(readFileSync(path)).digest('hex')]))
  return {
    inputTreeSha256: createHash('sha256').update(JSON.stringify(inputs)).digest('hex'), inputs,
    gitBaseRevision: spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() || null,
    nodeVersion: process.versions.node,
    note: 'The input-tree digest identifies tested working source, tests, fixtures and build/dependency inputs. Git HEAD is contextual only. Private configuration, provider state and generated output are excluded.'
  }
}
