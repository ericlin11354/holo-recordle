import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves the site from /<repo-name>/; the deploy workflow sets
  // BASE_PATH to that. Locally the site stays at /.
  base: process.env.BASE_PATH ?? '/',
})
