// The upgrade tree's presses checked on the chapter table (a video game; the owner's bug of 2026-12-02: "Clicking on
// the A-REARM lens doesn't upgrade. It instead closes and reopens the tree"). The look's page served by vite (closed at
// the end), headless on the GPU, with a save where the LIGHT is owned and nothing of its tree bought (SOONER next,
// A REARM locked behind it): its stand pressed (the tree up), then
//   - A REARM pressed: refused; the tree must stay up the whole time (grown never under 0.95), nothing picked, the press
//     marked refused (window.__table.tree, tableScreen.ts);
//   - SOONER pressed twice: picked, then bought; the tree stays up through both.
// Frames are kept from just before the refused press to 0.6 s after it (the lens's shake, the pulse on SOONER). Exits
// non-zero if a check fails.
//
//   node tools/treePressCheck.mjs <out folder> [WxH, 1280x720]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1280x720').split('x').map(Number);
if (!out) throw new Error('treePressCheck: node tools/treePressCheck.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
/** A save with the LIGHT owned and none of its tree: the owner's case. */
const SAVE = { version: 1, currency: 2000, unlocked: ['hog', 'light'], missions: { 'geisa-1': { won: true, stars: [true, true, false], bestKills: 900 } } };
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5394, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/look/game.html`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const report = { checks: {}, samples: {}, frames: [], errors: [] };
let ok = true;
const check = (name, isOk, what) => { report.checks[name] = { ok: isOk, ...what }; if (!isOk) ok = false; };
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => report.errors.push(String(e)));
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, SAVE);
  await page.goto(base, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  const tree = () => page.evaluate(() => window.__table.tree?.() ?? null);
  /** The tree sampled every 40 ms for `ms` (frames kept as `name`-n when `frames`). */
  const sample = async (ms, name, frames = 0) => {
    const got = [];
    for (let t = 0, n = 0; t <= ms; t += 40) {
      got.push(await tree());
      if (n < frames) { const f = join(out, `${name}-${String(n).padStart(2, '0')}.png`); await page.screenshot({ path: f }); report.frames.push(f); n++; }
      await page.waitForTimeout(40);
    }
    return got;
  };
  await page.click('[data-offer="light"]', { force: true });
  await page.waitForTimeout(1500);
  const up = await tree();
  check('the tree up on the LIGHT', up?.at === 'light' && up.grown > 0.95, { up });
  await page.mouse.move(4, 4);
  await page.screenshot({ path: join(out, 'refused-before.png') });
  await page.click('[data-lens="a:0"]', { force: true });
  const refused = await sample(1200, 'refused', 12);
  report.samples.refused = refused;
  const least = Math.min(...refused.map(q => q?.grown ?? 0));
  check('a refused press leaves the tree up', least > 0.95 && refused.every(q => q?.at === 'light'), { least });
  check('a refused press picks nothing and is marked refused', refused.at(-1)?.picked === null && Number.isFinite(refused.at(-1)?.refusedAt), { last: refused.at(-1) });
  await page.click('[data-lens="std:0"]', { force: true });
  const picked = await sample(600, 'pick');
  check('SOONER picked, the tree up', picked.at(-1)?.picked === 'std:0' && Math.min(...picked.map(q => q?.grown ?? 0)) > 0.95, { last: picked.at(-1) });
  await page.click('[data-lens="std:0"]', { force: true });
  const bought = await sample(1200, 'buy');
  check('SOONER bought, the tree up', bought.at(-1)?.picked === null && Math.min(...bought.map(q => q?.grown ?? 0)) > 0.95, { last: bought.at(-1) });
  await page.screenshot({ path: join(out, 'bought.png') });
} catch (e) { report.errors.push(String(e)); ok = false; } finally {
  await browser.close();
  await server.close();
}
writeFileSync(join(out, 'treePressCheck.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.checks, null, 1), report.errors);
process.exit(ok && !report.errors.length ? 0 : 1);
