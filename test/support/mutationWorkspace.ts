import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

/** Copy exactly the declared tested inputs, refusing changes while a run is active. */
export function copyMutationWorkspace(directory: string, inputs: Readonly<Record<string, string>>): void {
  mkdirSync(directory)
  for (const [relative, digest] of Object.entries(inputs)) {
    if (isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) throw new Error('Mutation inputs must be relative source paths.')
    const bytes = readFileSync(resolve(relative))
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error(`Tested inputs changed during the mutation run: ${relative}`)
    const target = join(directory, relative)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes)
  }
  symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction')
}
