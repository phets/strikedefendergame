/**
 * The page's build: relative paths, so the desktop app opens it from disk (electron/main.cjs); the area package
 * served from areas/ as it is.
 *
 * @module
 */
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  publicDir: 'areas',
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 4000 },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
