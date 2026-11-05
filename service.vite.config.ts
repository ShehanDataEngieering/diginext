import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  envDir: false,
  build: {
    ssr: resolve('src/service/index.ts'),
    target: 'node24',
    outDir: 'service-dist',
    rollupOptions: { output: { format: 'cjs', entryFileNames: 'index.cjs' } }
  }
})
