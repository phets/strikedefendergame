/**
 * The opening's load on the wall, from a cold page (in the strike video game, a 1985 tower defence on a painted sand
 * table; the owner's pick of 2026-12-15, "H, ticked down sheet": src/ui/table/loadingSheet.ts): the look's one file
 * (dist/strikedefendergame-look.html, built by tools/lookGame.mjs) opened from disk headless on the GPU in a fresh
 * browser, and shot as it plays: the title frame, the loading sheet early, in the middle and almost done (by the
 * ticks drawn, `__table.opening.ink`; on a build without the sheet, by the loading's share), and the case opening.
 * Also `load.json`: when the case was open and every frame's loading share and opening clock (the load's total time,
 * to compare a build against main's), and the frames' worst gaps.
 *
 *   node tools/loadingSheetShots.mjs <out folder> [WxH, 1920x1080]   (PREBUILT=1: dist/'s file as it is; SHOTS=0:
 *   the timing only, no screenshot taken)
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser } from './lib/lookPage.mjs';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1920x1080').split('x').map(Number);
if (!out) throw new Error('loadingSheetShots: node tools/loadingSheetShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
const SHOTS = process.env.SHOTS !== '0';
if (process.env.PREBUILT !== '1') execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
if (!existsSync(file)) throw new Error(`loadingSheetShots: no ${file}`);

/** The shots: name, and what the page must show first (evaluated in the page, `o` the opening's hook). */
const SHOTS_AT = [
  ['1-title', 'o.t >= 7.4'],
  ['2-sheet-early', 'o.ink !== undefined ? o.ink >= 1 && o.ink < 1.05 : o.share >= 0.16'],
  ['3-sheet-middle', 'o.ink !== undefined ? o.ink >= 3 && o.ink < 3.05 : o.share >= 0.5'],
  ['4-sheet-almost', 'o.ink !== undefined ? o.ink >= 5 && o.ink < 5.05 : o.share >= 0.86'],
  ['5-sheet-done', 'o.ink !== undefined ? o.ink >= 6 : o.share >= 1'],
  ['6-opening', 'o.lid >= 0.5'],
];

const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const result = { errors: [], shots: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { result.errors.push(String(e).slice(0, 300)); code = 1; });
  await page.addInitScript(() => {
    const log = (window.__ls = { frames: [] });
    let last = performance.now();
    const tick = now => {
      const o = window.__table?.opening;
      if (o && log.frames.length < 30000) log.frames.push([Math.round(now), Math.round(now - last), +o.t.toFixed(3), +(o.share ?? 0).toFixed(4), o.ink ?? -1, window.__table?.view === 'table' ? 1 : 0]);
      if (window.__table?.view === 'table' && log.openAt === undefined) log.openAt = now;
      if (window.__table?.ready && log.readyAt === undefined) log.readyAt = now;
      last = now;
      if (log.openAt === undefined || now - log.openAt < 4000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto(`${pathToFileURL(file).href}`, { waitUntil: 'commit', timeout: 180000 });
  for (const [name, when] of SHOTS_AT) {
    if (!SHOTS) break;
    try {
      await page.waitForFunction(w => { const o = window.__table?.opening; return !!o && window.__tableShownAt !== undefined && Function('o', `return ${w}`)(o); }, when, { timeout: 240000, polling: 'raf' });
    } catch { result.errors.push(`${name}: not reached`); continue; }
    const png = await page.screenshot();
    writeFileSync(join(out, `${name}.png`), png); result.shots.push(name);
  }
  await page.waitForFunction(() => window.__ls.openAt !== undefined, null, { timeout: 280000, polling: 250 });
  await page.waitForTimeout(4200);
  const ls = await page.evaluate(() => ({ ...window.__ls, shownAt: window.__tableShownAt, laidAt: window.__tableLaidAt, warmMs: performance.getEntriesByName('board-warm').filter(e => e.startTime < (window.__ls.readyAt ?? Infinity)).reduce((a, e) => a + e.duration, 0), marks: performance.getEntriesByType('mark').filter(m => m.name.startsWith('lay-')).map(m => [m.name, Math.round(m.startTime)]), warm: performance.getEntriesByName('board-warm').map(e => [Math.round(e.startTime), +e.duration.toFixed(1), String(e.detail ?? '').slice(0, 24)]) }));
  const titleAt = ls.frames.find(f => f[2] >= 6.5);
  Object.assign(result, {
    caseOpenS: +(ls.openAt / 1000).toFixed(2), readyS: +((ls.readyAt ?? 0) / 1000).toFixed(2), shownS: +((ls.shownAt ?? 0) / 1000).toFixed(2), laidS: +((ls.laidAt ?? 0) / 1000).toFixed(2),
    loadStartS: titleAt ? +(titleAt[0] / 1000).toFixed(2) : null, briefWarmMs: Math.round(ls.warmMs), marks: ls.marks, warm: ls.warm,
    worstGapMs: Math.max(...ls.frames.map(f => f[1])), frames: ls.frames,
  });
  console.log(`loadingSheetShots: shown ${result.shownS} s, load from ${result.loadStartS} s, ready ${result.readyS} s, case open ${result.caseOpenS} s; shots ${result.shots.join(' ')}`);
  if (SHOTS && result.shots.length) {
    const tw = Math.round(W / 3), th = Math.round(H / 3), files = result.shots.map(n => join(out, `${n}.png`));
    const tiles = await Promise.all(files.map(f => sharp(f).resize(tw, th).toBuffer()));
    const cols = 3, rows = Math.ceil(tiles.length / cols);
    await sharp({ create: { width: cols * tw + (cols - 1) * 6, height: rows * th + (rows - 1) * 6, channels: 3, background: '#111' } })
      .composite(tiles.map((t, k) => ({ input: t, left: (k % cols) * (tw + 6), top: Math.floor(k / cols) * (th + 6) }))).png().toFile(join(out, 'contact-sheet.png'));
  }
} catch (e) { console.error(`loadingSheetShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'load.json'), JSON.stringify(result));
  await browser.close();
}
process.exit(code);
