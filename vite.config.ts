/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

const PORT = 25653;

export default defineConfig({
  base: './',
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
  build: { rolldownOptions: { input: ['index.html', 'plants.html', 'editor.html', 'locomotion-test.html'] } },
  optimizeDeps: { exclude: ['@dimforge/rapier3d-simd-compat'] },
  // the physics runs are slow and have to pass on a busy machine too
  test: { environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 60_000 },
});
