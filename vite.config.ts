import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// GitHub Pages serves the site at /<repo>/. Override with VITE_BASE=/ for other hosts.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/actually-finish-textbooks/',
  plugins: [react()],
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    // infra/ has its own package and tests (cd infra && npm test).
    exclude: [...configDefaults.exclude, 'infra/**'],
  },
})
