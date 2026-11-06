import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from './environment'

// Invoked inside one heavy lease, before setup through finally cleanup.
loadTestEnvironment()
const directory = mkdtempSync(join(tmpdir(), 'diginext19-checks-'))
try {
  for (const [command, args] of [
    ['npm', ['run', 'typecheck']],
    [resolve('node_modules/.bin/electron-vite'), ['build', '--mode', 'test', '--outDir', join(directory, 'desktop')]],
    [resolve('node_modules/.bin/vite'), ['build', '--config', 'service.vite.config.ts', '--outDir', join(directory, 'service')]],
    ...['test:parse', 'test:sample', 'test:env'].map(name => ['npm', ['run', name]])
  ] as [string, string[]][]) execFileSync(command, args, { stdio: 'inherit', timeout: 180000 })
} finally { rmSync(directory, { recursive: true, force: true }) }
