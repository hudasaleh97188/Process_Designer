import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const target = `http://127.0.0.1:${process.env.PORT ?? 4300}`
export default defineConfig({
  plugins: [react()],
  root: import.meta.dirname,
  server: { port: 5173, proxy: { '/api': { target, ws: true } } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1600 },
})
