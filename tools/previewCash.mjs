/**
 * A try-out copy of the look's one file (a video game): the same page with its start money set (window.__startCash,
 * read by src/game/app.ts), so the owner can buy every type in his first minutes. Never the game itself: the copy is
 * published beside the preview, under its own name.
 *
 * node tools/previewCash.mjs [money] [file]   (5000 and dist/strikedefendergame-look.html by default)
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';

const money = Number(process.argv[2] ?? 5000), from = process.argv[3] ?? 'dist/strikedefendergame-look.html';
const page = readFileSync(from, 'utf8');
if (!page.includes('<head>')) throw new Error(`previewCash: no <head> in ${from}`);
const to = from.replace(/\.html$/, `-cash${money}.html`);
writeFileSync(to, page.replace('<head>', `<head><script>window.__startCash = ${money};</script>`));
console.log(`previewCash: ${to}`);
