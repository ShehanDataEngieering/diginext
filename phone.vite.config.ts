import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { publicDesktopConfiguration } from './src/main/config/environment'

// Explicit process inputs only. Never read a service/desktop .env file or expose
// Vite's default VITE_* prefix to the public website.
export default defineConfig(() => {
  const config = publicDesktopConfiguration({
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL ?? '',
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY ?? '',
    DIGINEXT_SERVICE_URL: 'https://localhost'
  }, 'production')
  return { root: resolve('src/phone'), base: '/phone/', envDir: false as const, envPrefix: [],
    define: { __PHONE_AUTH__: JSON.stringify({ url: config.VITE_SUPABASE_URL, key: config.VITE_SUPABASE_ANON_KEY }) },
    plugins: [react()], build: { outDir: resolve('phone-dist'), emptyOutDir: true, target: 'es2020' } }
})
