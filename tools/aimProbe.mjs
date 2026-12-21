/**
 * Whether the aim draws (a video game): the look's page served by vite, headless on the GPU and muted; each of
 * `missions` played at four times the speed to the times given, then paused, the given unit types staged on the shelf
 * (`SDG_TYPES`, comma-separated; default the mission's own, HOG and LIGHT) and, for each, a call drawn (then cancelled) over the
 * first, the middle and the last vehicle on the roads: the marks' layer's use before and while aiming (its shapes'
 * room, its tiles' lists), the shapes added, and a shot each. A row with no more shapes while aiming than before is an
 * aim not drawn (the owner, 2026-12-21: "sometimes they're not drawn").
 *
 *   node tools/aimProbe.mjs <out folder> [mission:t1,t2 ...]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('aimProbe: node tools/aimProbe.mjs <out folder> [mission:t1,t2 ...]');
const plan = (process.argv.length > 3 ? process.argv.slice(3) : ['geisa-hold:90,200', 'geisa-nw:90,200']).map(a => { const [m, ts] = a.split(':'); return { m, ts: ts.split(',').map(Number) }; });
const STAGED = (process.env.SDG_TYPES ?? 'hog,light').split(',').filter(Boolean);
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const rows = [], errors = [];
const total = k => Object.values(k ?? {}).reduce((a, b) => a + b, 0);
try {
  for (const { m, ts } of plan) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    page.on('pageerror', e => errors.push(`${m}: ${String(e).slice(0, 300)}`));
    page.on('console', c => { if (c.type() === 'error' || c.type() === 'warning') errors.push(`${m} console: ${c.text().slice(0, 300)}`); });
    await page.goto(`${origin}look/game.html?mission=${m}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    await page.evaluate(() => window.__strike.setSpeed(4));
    for (const t of ts) {
      await page.waitForFunction(q => window.__strike.time() >= q || window.__strike.isPaused(), t, { timeout: 600000, polling: 200 });
      if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('Space');
      const types = await page.evaluate(staged => { window.__strike.setMoney(99999); return window.__strike.stageFleet(staged); }, STAGED);
      const vs = await page.evaluate(() => window.__strike.roadVehicles());
      for (const [which, target] of [['first', vs[0]], ['middle', vs[Math.floor(vs.length / 2)]], ['last', vs[vs.length - 1]]]) {
      if (!target) continue;
      await page.evaluate(q => { const now = window.__strike.cameraNow(); window.__strike.lookFrom({ ...now, at: { x: q.x, y: q.y }, dist: 900 }); }, target);
      for (const type of types) {
        const picked = await page.evaluate(q => window.__strike.pickType(q), type);
        await page.mouse.move(80, 80);
        await page.waitForTimeout(500);
        const before = await page.evaluate(() => ({ use: window.__strike.marksUse(), kinds: window.__strike.markKinds(), ready: window.__strike.isReady() }));
        const p = await page.evaluate(q => window.__strike.screenOf(q.x, q.y), target);
        if (!p) { rows.push({ m, t, which, type, error: 'target off screen' }); continue; }
        await page.mouse.move(p.x - 70, p.y - 30, { steps: 3 });
        await page.waitForTimeout(400);
        const hover = await page.evaluate(() => ({ use: window.__strike.marksUse(), kinds: window.__strike.markKinds() }));
        await page.mouse.down();
        await page.mouse.move(p.x + 70, p.y + 30, { steps: 12 });
        await page.waitForTimeout(600);
        const during = await page.evaluate(() => ({ use: window.__strike.marksUse(), kinds: window.__strike.markKinds() }));
        await page.screenshot({ path: join(out, `${m}-${t}-${which}-${type}.jpg`), type: 'jpeg', quality: 60 });
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await page.waitForTimeout(300);
        const row = { m, t, which, type, picked, ready: before.ready, before: total(before.kinds), hover: total(hover.kinds), during: total(during.kinds), use: during.use, beforeUse: before.use };
        rows.push(row);
        console.log(`aimProbe: ${JSON.stringify(row)}`);
      }
      }
      await page.keyboard.press('Space');
    }
    await page.close();
  }
} catch (e) {
  errors.push(String(e?.stack ?? e));
  console.error(`aimProbe: ${e?.stack ?? e}`);
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify({ rows, errors }, null, 2));
  await browser.close();
  await server.close();
}
