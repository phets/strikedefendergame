// After `vite build`: the page and its scripts made into one HTML file, dist/strikedefendergame.html, which the owner
// downloads and opens from disk (docs/HOUSE-RULES.md 5). The area's files are already inside the script as data URLs
// (vite.config.ts); a page opened from disk is a secure context, so WebGPU works in it.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { missingHere } from './packedNames.mjs';

// The packed files the code names that this checkout lacks (packed/ is not in git: a builder's may be older than the
// game's): the build stops, naming them and the way to get them, as the look's build does (tools/lookGame.mjs). Vite
// leaves a missing file as a fetch at run time, which a page opened from disk cannot do: the stopwatch's model missing
// built a page whose battle never started.
{
  const missing = missingHere();
  if (missing.length) {
    console.error(`inline: ${missing.length} packed file(s) the game names are missing here: ${missing.join(', ')}.
Run npm run pack:copy -- <a checkout that has them>, or npm run pack:assets (needs toktx).`);
    process.exit(1);
  }
}

const DIST = 'dist';
let html = readFileSync(join(DIST, 'index.html'), 'utf8');
// The Basis transcoder inside the page too (the stopwatch's model has a KTX2 texture, src/ui/stopwatch.ts): a page
// opened from disk cannot fetch it, so a small script answers the transcoder's two fetches from the page (as the look's
// build does for all its files, tools/lookGame.mjs).
const BASIS = 'node_modules/three/examples/jsm/libs/basis';
const transcoder = Object.fromEntries(['basis_transcoder.js', 'basis_transcoder.wasm'].map(f => [f, readFileSync(join(BASIS, f)).toString('base64')]));
const shim = `<script>(() => {
  const files = ${JSON.stringify(transcoder)}, real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url, name = Object.keys(files).find(f => url.split('?')[0].endsWith('/' + f));
    if (!name) return real(input, init);
    return new Response(Uint8Array.from(atob(files[name]), c => c.charCodeAt(0)), { headers: { 'Content-Type': name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' } });
  };
})();</script>`;
html = html.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/g, (_, file) => {
  // Kept from ending the script element early.
  const code = readFileSync(join(DIST, file), 'utf8').replace(/<\/script/g, '<\\/script');
  return `${shim}<script type="module">${code}</script>`;
});
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/g, (_, file) => `<style>${readFileSync(join(DIST, file), 'utf8')}</style>`);
if (/src="\.\/assets\//.test(html)) throw new Error('inline: a script was left outside the page');
writeFileSync(join(DIST, 'strikedefendergame.html'), html);
console.log(`inline: dist/strikedefendergame.html, ${(html.length / 1e6).toFixed(1)} MB`);
