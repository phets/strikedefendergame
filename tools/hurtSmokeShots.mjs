/**
 * A hurt enemy column's smoke pictured in the game (a video game; src/render/units/hurtSmoke.ts): the look's page served
 * by vite (closed at the end), headless on the GPU, a save with Geisa done; the mission's battle run until a column is
 * on its road, then its first vehicles left 100 %, 60 % (smoking) and 20 % (burning) of their hit points, the camera
 * brought over them close and far, a shot of each with a 2× crop round them, and the frames' times while it runs.
 *
 *   node tools/hurtSmokeShots.mjs <out folder> [query, rung=4] [mission, geisa-hold: one on the case chooser]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? 'rung=4', mission = process.argv[4] ?? 'geisa-hold';
if (!out) throw new Error('hurtSmokeShots: node tools/hurtSmokeShots.mjs <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const save = wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']);
const report = { query, shots: {}, errors: [] };
const SHARES = (process.env.SHARES ?? '0.6,0.2,0.6,0.2').split(',').map(Number);
let code = 0;
try {
  const [VW, VH] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`hurtSmokeShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`hurtSmokeShots: ${m.text().slice(0, 400)}`); } });
  await seedSave(page, save);
  await page.goto(`${origin}look/game.html?table&${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  // (The case chooser, #614: the case opened and the mission's world laid into the table, then a press on the mission's
  // area hatches it and a second on its start starts it, as a player does: tools/smokeOwner.mjs.)
  await page.waitForFunction(() => window.__table.view === 'table', null, { timeout: 180000 });
  await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 300000, polling: 250 });
  await page.click(`[data-mission="${mission}"]`, { force: true });
  await page.waitForTimeout(1500);
  await page.click(`[data-start="${mission}"]`);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.waitForFunction(() => !!window.__strike.leadIn(0), null, { timeout: 420000, polling: 500 });
  await page.waitForTimeout(Number(process.env.RUN_MS ?? 40000));
  const places = await page.evaluate(sh => window.__strike.hurtVehicles(sh), SHARES);
  console.log(`hurtSmokeShots: hurt ${JSON.stringify(places)}`);
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const tick = () => { const n = performance.now(); g.push(n - last); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ mean: +(g.reduce((a, b) => a + b, 0) / g.length).toFixed(1), p99: +g[Math.floor(g.length * 0.99)].toFixed(1), worst: +g[g.length - 1].toFixed(1) }); } }; requestAnimationFrame(tick); }), ms);
  // (AIM=k: the camera over the k-th hurt vehicle's place when hurt (a wreck stands still), else over the road just behind
  // the lead, where the hurt vehicles drive.)
  const aim = process.env.AIM ? places[Number(process.env.AIM)] ?? null : null;
  for (const [name, dist] of [['close', Number(process.env.CLOSE ?? 200)], ['far', Number(process.env.FAR ?? 700)]]) {
    // (The camera over the hurt vehicles' middle, where they are now: the battle runs on, so it is brought again each time.)
    await page.evaluate(([d, at]) => { const v = at ?? window.__strike.leadIn(-2); if (v) window.__strike.lookAtPoint(v.x, v.y, d); }, [dist, aim]);
    await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 5000));
    await page.evaluate(([d, at]) => { const v = at ?? window.__strike.leadIn(-2); if (v) window.__strike.lookAtPoint(v.x, v.y, d); }, [dist, aim]);
    // (LOW=1: the camera tilted to its lowest, the smoke against the far ground and sky: the right button's drag.)
    if (process.env.LOW) { await page.mouse.move(VW / 2, VH / 2); await page.mouse.down({ button: 'right' }); await page.mouse.move(VW / 2, VH * 0.05, { steps: 10 }); await page.mouse.up({ button: 'right' }); await page.mouse.move(8, VH - 8); }
    await page.waitForTimeout(400);
    report.shots[name] = await paces(2000);
    console.log(`hurtSmokeShots: ${name} ${JSON.stringify(report.shots[name])}`);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const w = Math.round(VW / 3), h = Math.round(VH / 3);
    await sharp(join(out, `${name}.png`)).extract({ left: Math.round(VW / 2 - w / 2), top: Math.round(VH / 2 - h / 2), width: w, height: h }).resize(w * 2, h * 2, { kernel: 'lanczos3' }).toFile(join(out, `${name}-crop.png`));
  }
} catch (e) { console.error(`hurtSmokeShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
