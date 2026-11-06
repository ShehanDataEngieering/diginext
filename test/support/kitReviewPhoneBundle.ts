import { execFileSync } from 'node:child_process'
import { isAbsolute, resolve } from 'node:path'
import { loadTestEnvironment } from './environment'
const values = loadTestEnvironment()
if (!isAbsolute(process.argv[2] ?? '')) throw new Error('Select the owned absolute bundle output.')
execFileSync(resolve('node_modules/.bin/vite'), ['build', '--config', 'phone.vite.config.ts', '--outDir', process.argv[2]], {
  env: { PATH: process.env.PATH, VITE_SUPABASE_URL: values.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: values.VITE_SUPABASE_ANON_KEY }, stdio: 'inherit', timeout: 120000
})
