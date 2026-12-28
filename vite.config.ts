/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

const PORT = 25653;

export default defineConfig({
  base: './',
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
  build: { rolldownOptions: { input: ['index.html', 'plants.html', 'animals.html'] } },
  optimizeDeps: { exclude: ['@dimforge/rapier3d-simd-compat'] },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
