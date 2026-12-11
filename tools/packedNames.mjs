/**
 * The packed files the game's code names (a video game; packed/ is not in git, so a builder's may be older than the
 * game's), and those of them a checkout lacks: the one-file look build (tools/lookGame.mjs) refuses to build without
 * them. A file the page asks for that is not in its payload is fetched from the page's own folder, which a page opened
 * from disk cannot do ("Failed to fetch"); a glob that matches nothing gives the code no URL at all, and a loader then
 * fetches the page itself. Both are caught here, at build time, never in the owner's file.
 *
 * @module
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

/** Every .ts file under `dir`. */
const sources = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? sources(p) : p.endsWith('.ts') ? [p] : []; });

/** A glob's pattern (one `*` at most per name, as the code writes them) as a test of a file name. */
const nameTest = pattern => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);

/**
 * What the code in `texts` (each a source file's text, keyed by its path) names under packed/ and the checkout lacks,
 * by `has(path)` and `list(dir)` (the files in a folder, none when it is missing): every literal packed/<path>.glb or
 * .ktx2 missing, every name under one of packed/'s folders written as data ('landmarks/op_alpha.glb', which a loader
 * puts after `packed/` at run time: src/render/areaSpecials.ts) missing, and every `import.meta.glob` pattern under
 * packed/ that matches nothing (`packed/room/*.ktx2`).
 */
export function missingPacked(texts, has, list) {
  const missing = new Set(), folders = new Set(list('packed'));
  for (const [file, text] of Object.entries(texts)) {
    for (const m of text.matchAll(/packed\/[\w/.-]+\.(?:glb|ktx2)/g)) if (!has(m[0])) missing.add(m[0]);
    for (const m of text.matchAll(/'([\w-]+)\/([\w/.-]+\.(?:glb|ktx2))'/g)) {
      const path = `packed/${m[1]}/${m[2]}`;
      if (folders.has(m[1]) && !has(path)) missing.add(path);
    }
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

/** A source file's string literals (quoted, without `/`) and their words (`'spruce#0'` gives `spruce` and `0` too): the
 * values a placeholder of its file names may take. */
const literalsOf = text => [...text.matchAll(/'([^'\\/\n]*)'|"([^"\\/\n]*)"/g)].flatMap(m => [m[1] ?? m[2], ...(m[1] ?? m[2]).split(/[^\w.-]+/)]);
/** `s` as a regular expression's literal text. */
const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A template literal's text as a test of a name: each `${…}` one of `values`. */
const templateTest = (tpl, values) => new RegExp(`^${tpl.split(/\$\{[^}]*\}/).map(escaped).join(`(?:${values.map(escaped).join('|')})`)}$`);
/** The last `n` folders and name of `path`. */
const tail = (path, n) => path.split('/').slice(-n).join('/');
/**
 * The packed files in `outs` (packed/<path>, as tools/bake/pack.ts lists them in packed/sizes.json) that no code in
 * `texts` (each a source file's text, keyed by its path) loads, so they would ride in the one-file build unseen. A file is
 * loaded when the code names it:
 * - by its path (`packed/props/stopwatch.glb`), or its end (`'landmarks/brocken.glb'`, under a packed folder);
 * - by an `import.meta.glob` over packed/;
 * - by a template literal that builds its path or its end (`${dir}/${name}_staged_${s}.glb`), each `${…}` one of the
 *   string literals (or their words) of the template's file or the files it imports. So `${name}` from the archetypes'
 *   list builds `house1_staged_f.glb`, never a landmark's, which no list there holds.
 */
export function unloadedPacked(texts, outs) {
  const textOf = Object.fromEntries(Object.entries(texts).map(([f, t]) => [f.replaceAll('\\', '/'), t]));
  const named = new Set(), ends = [], tests = [];
  for (const [file, text] of Object.entries(textOf)) {
    for (const m of text.matchAll(/packed\/[\w/.-]+\.(?:glb|ktx2)/g)) named.add(m[0]);
    for (const m of text.matchAll(/'([\w/.-]+\.(?:glb|ktx2))'|"([\w/.-]+\.(?:glb|ktx2))"/g)) ends.push((m[1] ?? m[2]).replace(/^.*packed\//, ''));
    for (const g of text.matchAll(/import\.meta\.glob(?:<[^>]*>)?\(\s*(\[[^\]]*\]|'[^']*'|"[^"]*")/g)) {
      for (const q of g[1].matchAll(/'([^']*)'|"([^"]*)"/g)) {
        const path = posix.normalize(posix.join(posix.dirname(file), q[1] ?? q[2]));
        if (path.startsWith('packed/')) tests.push({ n: 0, re: nameTest(path) });
      }
    }
    const near = [file, ...[...text.matchAll(/from\s+'(\.[^']+)'/g)].map(m => posix.normalize(posix.join(posix.dirname(file), m[1])))
      .flatMap(p => [p, `${p}.ts`]).filter(p => textOf[p] !== undefined)];
    const values = [...new Set(near.flatMap(p => literalsOf(textOf[p])))];
    for (const t of text.matchAll(/`([^`]*\.(?:glb|ktx2))`/g)) {
      const at = t[1].indexOf('packed/');
      // (its path from packed/ on, or the part after its last `${…}/`, the folder a caller passes)
      const tpl = at >= 0 ? t[1].slice(at) : t[1].replace(/^.*\$\{[^}]*\}\//, '');
      tests.push({ n: at >= 0 ? 0 : tpl.split('/').length, re: templateTest(tpl, values) });
    }
  }
  return outs.filter(out => !(named.has(out) || ends.some(e => out.endsWith(`/${e}`))
    || tests.some(t => t.re.test(t.n ? tail(out, t.n) : out)))).sort();
}

/** The packed files among `outs` (by default those this checkout's packed/sizes.json lists; none when it has not
 * packed) that its src/ never loads. */
export function unloadedHere(outs) {
  const list = outs ?? (existsSync('packed/sizes.json') ? JSON.parse(readFileSync('packed/sizes.json', 'utf8')).map(r => r.out) : []);
  const texts = Object.fromEntries(sources('src').map(p => [p.replaceAll('\\', '/'), readFileSync(p, 'utf8')]));
  return unloadedPacked(texts, list);
}
