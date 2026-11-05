import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readDesktopEnvironment } from './src/main/config/environment'

export default defineConfig(({ mode }) => {
  const environment = readDesktopEnvironment(mode, process.cwd())
  return {
    main: {
      envDir: false,
      define: { __DIGINEXT_PUBLIC_CONFIG__: JSON.stringify(environment) },
      plugins: [externalizeDepsPlugin()]
    },
    preload: {
      envDir: false,
      plugins: [externalizeDepsPlugin()]
    },
    renderer: {
      envDir: false,
      define: {
        'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(environment.VITE_SUPABASE_URL),
        'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(environment.VITE_SUPABASE_ANON_KEY)
      },
      resolve: {
        alias: {
          '@renderer': resolve('src/renderer/src'),
          // shadcn/ui's published component source imports via "@/...".
          '@': resolve('src/renderer/src'),
          // Domain contracts contain no Node/Electron-only imports.
          '@shared': resolve('src/shared')
        }
      },
      plugins: [react(), tailwindcss()]
    }
  }
})
