import { build } from 'vite'
import { resolve } from 'node:path'
void build({ configFile: false, envDir: false, envPrefix: [],
 define: { __PHONE_AUTH__: JSON.stringify({ url: process.env.VITE_SUPABASE_URL, key: process.env.VITE_SUPABASE_ANON_KEY }) },
 build: { outDir: process.argv[2], emptyOutDir: true, target: 'es2020', lib: { entry: resolve('test/fixtures/phoneAuthControl.ts'), name: 'PhoneAuthControl', formats: ['iife'], fileName: () => 'auth-control.js' } } })
