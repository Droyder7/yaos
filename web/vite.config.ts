import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../server/web-dist',
    emptyOutDir: true,
  },
  optimizeDeps: {
    include: ['y-partyserver/provider'],
  },
})
