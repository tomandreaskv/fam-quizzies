import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The build lands inside the backend, so one server runs the whole quiz.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:8080' } },
  build: { outDir: '../backend/src/main/resources/static', emptyOutDir: true },
})
