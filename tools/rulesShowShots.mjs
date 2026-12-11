/**
 * The roads' edge band and a hover's reach pictured in the game (a video game; src/ui/edgeBand.ts,
 * src/ui/hoverReach.ts): the look's page served by vite (closed at the end), headless on the GPU, opened on the
 * mission (`?mission=`, the game sped up 4x until the shots), a save with Geisa done; its battle run until a column is on its road, then
 *   - the C-130 bought and picked, paused, the camera over the next wave's entry at the battle camera's distance and
 *     from 150 m (band-battle, band-150m);
 *   - a COBRA given a hover (giveHover) striking the lead, run until it hovers, paused, picked, the camera over its
 *     hover point far enough to hold the ring, and close on the ring's edge (hover-battle, hover-close).
 * Each shot's marks' kinds and the frames' pace are in report.json.
 *
 *   node tools/rulesShowShots.mjs <out folder> [mission, geisa-hold]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], mission = process.argv[3] ?? 'geisa-hold';
if (!out) throw new Error('rulesShowShots: node tools/rulesShowShots.mjs <out folder> [mission]');
mkdirSync(out, { recursive: true });
const [VW, VH] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { mission, shots: {}, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`rulesShowShots: page error: ${e}`); code = 1; });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?rung=4&testSpeed=4&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 240000 });
  if (await page.evaluate(() => window.__strike.isPaused())) await page.keyboard.press('Space');
  const battleDist = await page.evaluate(() => window.__strike.cameraNow().dist);
  await page.waitForFunction(() => !!window.__strike.leadIn(0), null, { timeout: 420000, polling: 500 });
  await page.waitForTimeout(6000);
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const tick = () => { const n = performance.now(); g.push(n - last); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ mean: +(g.reduce((a, b) => a + b, 0) / g.length).toFixed(1), p99: +g[Math.floor(g.length * 0.99)].toFixed(1) }); } }; requestAnimationFrame(tick); }), ms);
  const shot = async name => {
    await page.mouse.move(VW - 4, VH - 4);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(out, `${name}.png`) });
    report.shots[name] = { kinds: await page.evaluate(() => window.__strike.markKinds()), pace: await paces(1500) };
    console.log(`rulesShowShots: ${name} ${JSON.stringify(report.shots[name])}`);
  };
  // The band: the C-130 bought, picked while paused, the camera over the entry.
  await page.evaluate(() => { window.__strike.setMoney(9999); window.__strike.buyNow('c130'); });
  await page.waitForTimeout(800);
  await page.keyboard.press('Space');
  report.c130 = await page.evaluate(() => window.__strike.pickType('c130'));
  await page.evaluate(d => window.__strike.lookAtEntry(d), battleDist);
  await shot('band-battle');
  await page.evaluate(() => window.__strike.lookAtEntry(150));
  await shot('band-150m');
  // The hover: a COBRA with a hover strikes the lead, run until it hovers.
  // (Its lead tried again as the column runs on: a guided call takes no vehicle under forest.)
  report.cobra = { hover: await page.evaluate(() => window.__strike.giveHover('cobra', 600)), tries: 0 };
  await page.keyboard.press('Space');
  while (report.cobra.tries < 60 && !(await page.evaluate(() => window.__strike.strikeLead('cobra')))) { report.cobra.tries++; await page.waitForTimeout(1000); }
  report.cobra.picked = await page.evaluate(() => window.__strike.pickType('cobra'));
  console.log(`rulesShowShots: cobra ${JSON.stringify(report.cobra)}`);
  await page.waitForFunction(() => !!window.__strike.hoverReach(), null, { timeout: 120000, polling: 100 });
  await page.keyboard.press('Space');
  const reach = await page.evaluate(() => window.__strike.hoverReach());
  report.reach = reach;
  await page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), [reach.at.x, reach.at.y, reach.r * 2.6]);
  await shot('hover-battle');
  await page.evaluate(([x, y]) => window.__strike.lookAtPoint(x, y, 500), [reach.at.x, reach.at.y - reach.r]);
  await shot('hover-close');
} catch (e) {
  report.errors.push(String(e));
  console.error(`rulesShowShots: ${e}`);
  code = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
