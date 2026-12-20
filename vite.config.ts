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
  // (One script: the entries' dynamic imports, run once the intro's title is held, src/main.ts, kept in it.)
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: () => true, rollupOptions: { output: { inlineDynamicImports: true } } },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
