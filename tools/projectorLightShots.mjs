/**
 * The battle lit by the sun or by the map room's projector alone, pictured and timed (in the strike video game;
 * OPTIONS' LIGHTING, src/ui/projectorLight.ts; the light, src/render/look/projectorLamp.ts). Served by vite, headless on
 * the GPU, at 1600 x 900, `?gputime`: geisa-south from the sand table (so the beam lies over the relief's cut), played
 * to 90 s at x4 and paused at the default battle camera; then, the same moment:
 *
 * - `sun.png`, `projector.png`, `sun-again.png` (switched live and back, no reload), and from 13 km over the map's
 *   middle `sun-wide.png` and `projector-wide.png` (over the play camera's middle: the beam round the whole map, the room dark beyond);
 * - `options.png`: OPTIONS with LIGHTING on PROJECTOR (switched by its word on the sheet);
 * - `report.json`: the GPU's frame time (`__strike.gpuMs`) over `--rounds` interleaved windows of each light, and the
 *   pixel difference between `sun.png` and `sun-again.png`.
 *
 *   node tools/projectorLightShots.mjs <out folder> [--rounds 4] [--window 6000]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const args = process.argv.slice(2), out = args[0];
if (!out) throw new Error('projectorLightShots: node tools/projectorLightShots.mjs <out folder> [--rounds 4] [--window 6000]');
const flag = (name, d) => { const k = args.indexOf(`--${name}`); return k > 0 ? Number(args[k + 1]) : d; };
const ROUNDS = flag('rounds', 4), WINDOW_MS = flag('window', 6000), VW = 1600, VH = 900, MISSION = 'geisa-south';
mkdirSync(out, { recursive: true });
const report = { rounds: ROUNDS, windowMs: WINDOW_MS, gpu: { sun: [], projector: [] } };
const { server, origin } = await startVite({ hmr: false });
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { console.error(`projectorLightShots: ${String(e).slice(0, 300)}`); code = 1; });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?table&gputime`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table.view === 'table', null, { timeout: 180000 });
  await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 300000, polling: 250 });
  await page.click(`[data-mission="${MISSION}"]`, { force: true });
  await page.waitForTimeout(1500);
  await page.click(`[data-start="${MISSION}"]`);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.mouse.move(VW - 4, 4);
  await page.evaluate(() => window.__strike.setSpeed(4));
  await page.waitForFunction(() => window.__strike.time() > 90, null, { timeout: 420000, polling: 250 });
  await page.evaluate(() => window.__strike.setSpeed(0));
  const play = await page.evaluate(() => window.__strike.cameraNow());
  const relief = await page.evaluate(() => window.__table?.relief?.() ?? null);
  report.camera = play; report.relief = relief;
  /** The page's LIGHTING set (the same module the game reads). */
  const light = on => page.evaluate(async p => { (await import('/src/ui/projectorLight.ts')).setProjectorLit(p); }, on);
  const settle = () => page.waitForTimeout(2500);
  const shot = async name => { await page.screenshot({ path: join(out, `${name}.png`) }); console.log(`projectorLightShots: ${name}`); };
  const gpuOver = ms => page.evaluate(async span => {
    const all = [], until = performance.now() + span;
    await new Promise(done => { const step = now => { const g = window.__strike.gpuMs?.(); if (typeof g === 'number') all.push(g); if (now < until) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); });
    const s = all.slice(5).sort((a, b) => a - b);
    return s.length ? { median: +s[Math.floor(s.length / 2)].toFixed(3), p95: +s[Math.floor(s.length * 0.95)].toFixed(3), n: s.length } : null;
  }, ms);
  await light(false); await settle(); await shot('sun');
  await light(true); await settle(); await shot('projector');
  await light(false); await settle(); await shot('sun-again');
  // (Timed: the same paused moment, each light in turn.)
  for (let k = 0; k < ROUNDS; k++) for (const on of k % 2 ? [true, false] : [false, true]) { await light(on); await settle(); report.gpu[on ? 'projector' : 'sun'].push(await gpuOver(WINDOW_MS)); }
  // (From 13 km over the map's middle: the beam round the whole map.)
  await page.evaluate(p => window.__strike.lookFrom({ ...p, el: 1.0, dist: 13000 }), play);
  await light(false); await settle(); await shot('sun-wide');
  await light(true); await settle(); await shot('projector-wide');
  await page.evaluate(p => window.__strike.lookFrom(p), play); await settle();
  // (OPTIONS on the wall's screen: LIGHTING's PROJECTOR underlined.)
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__board?.isLive(), null, { timeout: 20000, polling: 30 });
  await page.waitForTimeout(400);
  const c = await page.evaluate(() => window.__board.centreOf('options'));
  await page.mouse.click(c.x, c.y); await page.mouse.move(VW - 4, VH - 4);
  await page.waitForFunction(() => window.__board?.isLive(), null, { timeout: 20000, polling: 30 });
  await page.waitForTimeout(800);
  await shot('options');
  // (The sun and the sun again, pixel by pixel: the switch back leaves no trace.)
  const [a, b] = await Promise.all(['sun', 'sun-again'].map(n => sharp(join(out, `${n}.png`)).removeAlpha().raw().toBuffer()));
  let most = 0, sum = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > most) most = d; }
  report.sunAgain = { meanDiff: +(sum / a.length).toFixed(4), mostDiff: most };
} catch (e) { console.error(`projectorLightShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
