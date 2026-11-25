/**
 * The page's build: relative paths and every asset inlined, made into one HTML file the owner opens from disk
 * (tools/inline.mjs, docs/HOUSE-RULES.md 5).
 *
 * @module
 */
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  publicDir: false,
  // Every asset inlined (the area's files as data URLs), so tools/inline.mjs can make one file opened from disk.
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: () => true },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
