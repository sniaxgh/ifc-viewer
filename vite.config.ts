/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ['VITE_', 'TAURI_'],
  build: { target: 'safari15', outDir: 'dist', chunkSizeWarningLimit: 2000 },
  optimizeDeps: { exclude: ['web-ifc'] },
  test: { include: ['test/**/*.test.ts'] },
});
