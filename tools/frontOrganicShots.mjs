/**
 * The front's tanks standing and moving like tanks, pictured (in the strike video game; src/rules/frontSpots.ts,
 * frontBound.ts): a front try-out mission served by vite, headless on the GPU, left to play with no call: its
 * opening at 0:05, the fight from the play camera at each of TIMES (s; 60,120,180), an 8 s loop from LOOP_AT (s; 122;
 * STILLS=1: none), then close on the shared border. Each shot's line says how many tanks drive.
 *
 *   node tools/frontOrganicShots.mjs <out folder> [mission, front-1]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';
const out = process.argv[2], mission = process.argv[3] ?? 'front-1', TIMES = (process.env.TIMES ?? '60,120,180').split(',').map(Number), LOOP_AT = Number(process.env.LOOP_AT ?? 122);
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => { console.error(`frontOrganicShots: page error: ${e}`); code = 1; });
  await page.goto(`${origin}look/game.html?mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const time = () => page.evaluate(() => window.__strike.time());
  const until = t => page.waitForFunction(q => window.__strike.time() >= q, t, { timeout: 600000, polling: 50 });
  const shot = async name => { await page.screenshot({ path: join(out, `${name}.png`) }); const q = await page.evaluate(() => window.__strike.front()); console.log(`frontOrganicShots: ${name} at ${(await time()).toFixed(1)} s: ours ${q.ours}, theirs ${q.theirs}, on road ${q.onRoad}, moving ${q.tanks.filter(t => t.isMoving && !t.isOnRoad && t.hp > 0).length}, lines ${q.stretches.map(s => Math.round(s.line)).join(' ')}`); return q; };
  await until(5);
  await shot(`${mission}-opening`);
  let n = 0, looped = false;
  for (const t of TIMES) {
    if (!looped && t >= LOOP_AT && !process.env.STILLS) {
      await until(LOOP_AT);
      const frames = [], t0 = await time();
      while ((await time()) < t0 + 8) frames.push(await page.screenshot({ type: 'jpeg', quality: 90 }));
      const small = await Promise.all(frames.map(b => sharp(b).resize(800).raw().toBuffer({ resolveWithObject: true })));
      const { width, height, channels } = small[0].info;
      await sharp(Buffer.concat(small.map(s => s.data)), { raw: { width, height: height * small.length, channels, pageHeight: height } }).webp({ quality: 80, effort: 4, loop: 0, delay: Array(small.length).fill(Math.round(8000 / small.length)) }).toFile(join(out, `${mission}-loop.webp`));
      console.log(`frontOrganicShots: loop of ${small.length} frames from ${t0.toFixed(1)} s`);
      looped = true;
    }
    await until(t);
    await shot(`${mission}-fight-${++n}`);
  }
  const q = await page.evaluate(() => window.__strike.front());
  const ours = q.tanks.filter(t => t.side === 'ours' && t.hp > 0 && !t.isOnRoad), theirs = q.tanks.filter(t => t.side === 'theirs' && t.hp > 0);
  let best = null;
  for (const a of ours) for (const b of theirs) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (!best || d < best.d) best = { d, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  if (best) { await page.evaluate(p => window.__strike.lookAtPoint(p[0], p[1], 520), [best.x, best.y]); await page.waitForTimeout(1200); await shot(`${mission}-close`); }
  await page.close();
} finally { await browser.close(); await server.close(); }
process.exit(code);
