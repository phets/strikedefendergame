/**
 * A picked-target weapon's bullseyes pictured in the game (a video game; src/ui/pickMarks.ts): the look's page served
 * by vite (closed at the end), headless on the GPU, at 1366 × 768; the mission's battle run until an anti-aircraft
 * vehicle is on its road, the VIPER, the WEASEL and the HOG bought, each picked-target weapon given two picks, then for
 * the VIPER and the WEASEL: hovered by the column (paused), the same a few seconds later running (the bullseyes
 * following the units), one unit picked (mid-pick: its target ring, the bullseyes still on every unit it can pick);
 * and the HOG's pattern call drawn across the road (its bullseyes at the units' places at T, unchanged). Each shot with
 * its frames' times in report.json.
 *
 *   node tools/pickShots.mjs <out folder> [query, rung=4] [mission, luebeck-1]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? 'rung=4', mission = process.argv[4] ?? 'luebeck-1';
if (!out) throw new Error('pickShots: node tools/pickShots.mjs <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const [VW, VH] = [1366, 768];
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { query, mission, shots: {}, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`pickShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) report.errors.push(m.text().slice(0, 400)); });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?table&${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.evaluate(m => window.__table.pick(m), mission);
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
  await page.evaluate(m => window.__table.start(m), mission);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.waitForFunction(() => !!window.__strike.leadIn(0, true), null, { timeout: 420000, polling: 500 });
  await page.evaluate(() => { window.__strike.setMoney(99999); for (const id of ['viper', 'weasel', 'hog']) window.__strike.buyNow(id); });
  await page.waitForTimeout(Number(process.env.RUN_MS ?? 12000));
  await page.evaluate(() => { window.__strike.givePicks('viper', 2); window.__strike.givePicks('weasel', 2); });
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const tick = () => { const n = performance.now(); g.push(n - last); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ mean: +(g.reduce((a, b) => a + b, 0) / g.length).toFixed(1), p99: +g[Math.floor(g.length * 0.99)].toFixed(1), worst: +g[g.length - 1].toFixed(1) }); } }; requestAnimationFrame(tick); }), ms);
  const shot = async (name, wait = 500) => {
    await page.waitForTimeout(wait);
    await page.screenshot({ path: join(out, `${name}.png`) });
    report.shots[name] = { kinds: await page.evaluate(() => window.__strike.markKinds()), paces: await paces(1000) };
    console.log(`pickShots: ${name} ${JSON.stringify(report.shots[name])}`);
  };
  /** The camera over the column's anti-aircraft lead, the clock paused. */
  const overLead = async () => {
    if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('Space');
    await page.evaluate(() => { const p = window.__strike.leadIn(0, true); window.__strike.lookAtPoint(p.x, p.y, Number(new URLSearchParams(location.search).get('shotDist') ?? 600)); });
    await page.waitForTimeout(600);
  };
  const leadOnScreen = aa => page.evaluate(a => { const p = window.__strike.leadIn(0, a); return p ? window.__strike.screenOf(p.x, p.y) : null; }, aa);
  for (const type of ['viper', 'weasel']) {
    await overLead();
    const ok = await page.evaluate(t => { window.__strike.setMoney(99999); return window.__strike.pickType(t); }, type);
    if (!ok) { console.log(`pickShots: no ${type} in the fleet`); continue; }
    report[type] = await page.evaluate(() => ({ ready: window.__strike.isReady() }));
    const lead = await leadOnScreen(true);
    // (Hovered beside the column: the cursor's ring snapped to the nearest unit it can take.)
    await page.mouse.move(lead.x + 90, lead.y + 60, { steps: 4 });
    await shot(`${type}-hover`);
    // (Running: the units drive on, their bullseyes under them.)
    await page.keyboard.press('Space');
    await shot(`${type}-follow`, Number(process.env.FOLLOW_MS ?? 4000));
    await page.keyboard.press('Space');
    // One unit picked (two picks: the call waits for the second).
    const now = await leadOnScreen(true);
    await page.mouse.move(now.x, now.y, { steps: 3 });
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.move(now.x + 120, now.y - 70, { steps: 4 });
    await shot(`${type}-mid`);
    await page.keyboard.press('Escape');
    await page.mouse.move(VW - 30, VH - 30);
  }
  // The HOG's pattern call drawn across the road ahead of the lead: its bullseyes at the units' places at T.
  await overLead();
  await page.evaluate(() => { window.__strike.setMoney(99999); window.__strike.pickType('hog'); });
  const ahead = await page.evaluate(() => window.__strike.aheadOfLead());
  if (ahead) {
    await page.mouse.move(ahead.a.x, ahead.a.y, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(ahead.b.x, ahead.b.y, { steps: 15 });
    await shot('hog-drawing');
    await page.keyboard.press('Escape');
    await page.mouse.up();
  }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
