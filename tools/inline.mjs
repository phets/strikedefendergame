// After `vite build`: the page and its scripts made into one HTML file, dist/strikedefendergame.html, which the owner
// downloads and opens from disk (docs/HOUSE-RULES.md 5). The area's files are already inside the script as data URLs
// (vite.config.ts); a page opened from disk is a secure context, so WebGPU works in it.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
let html = readFileSync(join(DIST, 'index.html'), 'utf8');
html = html.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/g, (_, file) => {
  // Kept from ending the script element early.
  const code = readFileSync(join(DIST, file), 'utf8').replace(/<\/script/g, '<\\/script');
  return `<script type="module">${code}</script>`;
});
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/g, (_, file) => `<style>${readFileSync(join(DIST, file), 'utf8')}</style>`);
if (/src="\.\/assets\//.test(html)) throw new Error('inline: a script was left outside the page');
writeFileSync(join(DIST, 'strikedefendergame.html'), html);
console.log(`inline: dist/strikedefendergame.html, ${(html.length / 1e6).toFixed(1)} MB`);
