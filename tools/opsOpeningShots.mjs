/**
 * The ops room's opening from a cold page (in the strike video game; the ops-room main screen, `?room=ops`, P7: the
 * room black, the left screen's projector on with FEZ GAMES, the title and the loading sheet, then the table's): the
 * look's one file (dist/strikedefendergame-look.html, built by tools/lookGame.mjs) opened from disk headless on the GPU
 * in a fresh browser, a frame shot about every 0.5 s from the page's first state (the olive screen) until 2.5 s after the chooser is open, and
 * laid out as `contact-sheet.png` (each tile labelled with its time, the opening's clock, the loading's share, the
 * ticks drawn and the two lamps). Also `load.json`: when the olive screen went, when the game was ready and when the
 * chooser was open (the load's time), s from the page's start.
 *
 *   node tools/opsOpeningShots.mjs <out folder> [WxH, 1920x1080]   (PREBUILT=1: dist/'s file as it is; SHOTS=0: the
 *   timing only)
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
if (!out) throw new Error('opsOpeningShots: node tools/opsOpeningShots.mjs <out folder> [WxH]');
mkdirSync(join(out, 'frames'), { recursive: true });
const SHOTS = process.env.SHOTS !== '0', EVERY_MS = 500, AFTER_OPEN_MS = 2500, MOST_MS = 240000;
if (process.env.PREBUILT !== '1') execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
if (!existsSync(file)) throw new Error(`opsOpeningShots: no ${file}`);

const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const result = { errors: [], frames: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { result.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) result.errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(() => {
    const log = (window.__ops = {});
    const tick = now => {
      const tb = window.__table;
      if (tb?.view === 'table' && log.openAt === undefined) log.openAt = now;
      if (tb?.ready && log.readyAt === undefined) log.readyAt = now;
      if (log.openAt === undefined || now - log.openAt < 5000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await page.goto(`${pathToFileURL(file).href}?room=ops`, { waitUntil: 'commit', timeout: 180000 });
  const state = () => page.evaluate(() => { const o = window.__table?.opening; return { open: window.__ops?.openAt ?? null, shown: window.__tableShownAt ?? null, o: o ? { t: o.t, share: o.share, ink: o.ink ?? -1, lamps: o.lamps ?? null } : null, view: window.__table?.view ?? null }; }).catch(() => null);
  let openSeen = null;
  // (The next shot EVERY_MS after the last one was due, or at once if the page held it longer: no bursts of catching up.)
  let due = t0;
  for (let k = 0; Date.now() - t0 < MOST_MS; k++) {
    if (Date.now() < due) await page.waitForTimeout(due - Date.now());
    due = Math.max(due + EVERY_MS, Date.now());
    const s = await state();
    // (Not before the page has its first state: its file's read and unpacking hold the page, a shot then only waits.)
    if (SHOTS && s && (s.o || s.view)) {
      const name = `f${String(k).padStart(3, '0')}.png`;
      try { await page.screenshot({ path: join(out, 'frames', name), timeout: 4000 }); result.frames.push({ name, atS: +((Date.now() - t0) / 1000).toFixed(2), ...s }); }
      catch { result.errors.push(`no shot at ${((Date.now() - t0) / 1000).toFixed(1)} s (the page busy)`); }
    }
    if (s?.open !== null && s?.open !== undefined && openSeen === null) openSeen = Date.now();
    if (openSeen !== null && Date.now() - openSeen > AFTER_OPEN_MS) break;
    if (!SHOTS && openSeen !== null) break;
  }
  const t = await page.evaluate(() => ({ open: window.__ops.openAt, ready: window.__ops.readyAt, shown: window.__tableShownAt }));
  const s = v => (typeof v === 'number' ? +(v / 1000).toFixed(2) : null);
  Object.assign(result, { shownS: s(t.shown), readyS: s(t.ready), openS: s(t.open) });
  console.log(`opsOpeningShots: olive screen off ${result.shownS} s, ready ${result.readyS} s, chooser open ${result.openS} s; ${result.frames.length} frames; ${result.errors.length} errors`);
  if (SHOTS && result.frames.length) {
    const cols = 6, tw = Math.round(W / cols), th = Math.round(H / cols), gap = 4, label = 22;
    const label1 = f => { const o = f.o; return `${f.atS.toFixed(1)}s ${o ? `t${o.t.toFixed(1)} ld${Math.round(o.share * 100)} ink${o.ink.toFixed(1)} L${o.lamps ? o.lamps.left.toFixed(1) : '-'} T${o.lamps ? o.lamps.table.toFixed(1) : '-'}` : f.view ?? 'boot'}`; };
    const tiles = await Promise.all(result.frames.map(async f => {
      const img = await sharp(join(out, 'frames', f.name)).resize(tw, th).toBuffer();
      const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${label}"><rect width="100%" height="100%" fill="#222"/><text x="4" y="16" font-family="monospace" font-size="13" fill="#eee">${label1(f)}</text></svg>`);
      return sharp({ create: { width: tw, height: th + label, channels: 3, background: '#222' } }).composite([{ input: svg, left: 0, top: 0 }, { input: img, left: 0, top: label }]).png().toBuffer();
    }));
    const rows = Math.ceil(tiles.length / cols);
    await sharp({ create: { width: cols * tw + (cols - 1) * gap, height: rows * (th + label) + (rows - 1) * gap, channels: 3, background: '#000' } })
      .composite(tiles.map((t, k) => ({ input: t, left: (k % cols) * (tw + gap), top: Math.floor(k / cols) * (th + label + gap) }))).png().toFile(join(out, 'contact-sheet.png'));
  }
} catch (e) { console.error(`opsOpeningShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'load.json'), JSON.stringify(result, null, 1));
  await browser.close();
}
process.exit(code);
