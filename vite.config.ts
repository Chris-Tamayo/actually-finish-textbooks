import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// GitHub Pages serves the site at /<repo>/. Override with VITE_BASE=/ for other hosts.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/actually-finish-textbooks/',
  plugins: [react()],
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
  },
})
