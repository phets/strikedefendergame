// The packed files the game's code names (a video game; packed/ is not in git, so a builder's may be older than the
// game's), and those of them a checkout lacks: the one-file look build (tools/lookGame.mjs) refuses to build without
// them. A file the page asks for that is not in its payload is fetched from the page's own folder, which a page opened
// from disk cannot do ("Failed to fetch"); a glob that matches nothing gives the code no URL at all, and a loader then
// fetches the page itself. Both are caught here, at build time, never in the owner's file.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

/** Every .ts file under `dir`. */
const sources = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? sources(p) : p.endsWith('.ts') ? [p] : []; });

/** A glob's pattern (one `*` at most per name, as the code writes them) as a test of a file name. */
const nameTest = pattern => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);

/**
 * What the code in `texts` (each a source file's text, keyed by its path) names under packed/ and the checkout lacks,
 * by `has(path)` and `list(dir)` (the files in a folder, none when it is missing): every literal packed/<path>.glb or
 * .ktx2 missing, and every `import.meta.glob` pattern under packed/ that matches nothing (`packed/room/*.ktx2`).
 */
export function missingPacked(texts, has, list) {
  const missing = new Set();
  for (const [file, text] of Object.entries(texts)) {
    for (const m of text.matchAll(/packed\/[\w/.-]+\.(?:glb|ktx2)/g)) if (!has(m[0])) missing.add(m[0]);
    for (const g of text.matchAll(/import\.meta\.glob(?:<[^>]*>)?\(\s*(\[[^\]]*\]|'[^']*'|"[^"]*")/g)) {
      for (const q of g[1].matchAll(/'([^']*)'|"([^"]*)"/g)) {
        const rel = q[1] ?? q[2], path = posix.normalize(posix.join(posix.dirname(file.replaceAll('\\', '/')), rel));
        if (!path.startsWith('packed/') || !path.includes('*')) continue;
        const dir = posix.dirname(path), test = nameTest(posix.basename(path));
        if (!list(dir).some(n => test.test(n))) missing.add(path);
      }
    }
  }
  return [...missing].sort();
}

/** What this checkout's src/ names under packed/ and lacks. */
export function missingHere() {
  const texts = Object.fromEntries(sources('src').map(p => [p.replaceAll('\\', '/'), readFileSync(p, 'utf8')]));
  return missingPacked(texts, existsSync, dir => existsSync(dir) ? readdirSync(dir) : []);
}

/** The packed files a built script `code` still fetches at run time: Vite leaves `new URL("…packed/…", import.meta.url)`
 * as it was when the file was missing at build time (it inlines the ones it finds), which a page opened from disk cannot
 * fetch. Each as `packed/<path>`. */
export function leftToFetch(code) {
  return [...new Set([...code.matchAll(/new URL\(\s*["'`]([^"'`]*?\bpacked\/[^"'`]+)["'`]\s*,\s*import\.meta\.url\s*\)/g)].map(m => m[1].slice(m[1].indexOf('packed/'))))].sort();
}
