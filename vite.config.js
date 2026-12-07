import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  build: { outDir: 'docs', emptyOutDir: true, chunkSizeWarningLimit: 650, target: 'es2022' }
})
