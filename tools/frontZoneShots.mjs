/**
 * The front drawn by the units themselves, pictured (in the strike video game; the mock-up look `?frontlook=u`,
 * src/ui/frontZones.ts): front-1 served by vite, headless on the GPU, its clock stepped by this tool (the same play
 * each run, no call made): the opening, a platoon on its road with its circles, the fight with and without the
 * light fill, close on the shared border, and a 7 s loop of the fight from the opening camera.
 *
 *   node tools/frontZoneShots.mjs <out folder>     (STILLS=1: no loop; FIGHT=<s>: the fight's time)
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('frontZoneShots: node tools/frontZoneShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
const FPS = 15, LOOP_S = 7, FRAMES = FPS * LOOP_S, LEAD = 8, FIGHT = Number(process.env.FIGHT ?? 100), COLUMN = Number(process.env.COLUMN ?? 30);
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => { console.error(`frontZoneShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`frontZoneShots: ${m.text().slice(0, 600)}`); });
  await page.addInitScript(() => { window.__frontLook = { look: 'u', freeze: true, steps: 0, noCues: true }; });
  await page.goto(`${origin}look/game.html?mission=front-1&frontlook=u${process.env.QUERY ? `&${process.env.QUERY}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const state = () => page.evaluate(() => ({ time: window.__strike.time(), front: window.__strike.front() }));
  /** The battle run on to `time` s of its own clock, then held. */
  const runTo = async time => {
    const now = await page.evaluate(() => window.__strike.time());
    await page.evaluate(n => { window.__frontLook.steps = n; }, Math.max(0, Math.round((time - now) * 50)));
    await page.waitForFunction(() => window.__frontLook.steps <= 0, null, { timeout: 180000, polling: 16 });
  };
  const lookAt = async p => { await page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), p); await page.waitForTimeout(1200); };
  const shot = async name => { await page.waitForTimeout(300); await page.screenshot({ path: join(out, `${name}.png`) }); const q = await state(); console.log(`frontZoneShots: ${name} at ${q.time.toFixed(1)} s ours ${q.front.ours} theirs ${q.front.theirs} on road ${q.front.onRoad}`); };
  const opening = [1300, -4800, 1900];
  await page.waitForTimeout(6000);
  await runTo(5);
  await shot('u-opening');
  // A platoon of ours on its road, its circles joining the line's.
  await runTo(COLUMN);
  let q = await state();
  const onRoad = q.front.tanks.filter(t => t.isOnRoad && t.hp > 0);
  if (onRoad.length) { const m = onRoad[Math.floor(onRoad.length / 2)]; await lookAt([m.x, m.y, Number(process.env.COLUMN_DIST ?? 900)]); }
  await shot('u-column');
  // The fight: with the light fill and without; close on the shared border, between one of ours and the nearest of theirs.
  await lookAt(opening);
  await runTo(FIGHT);
  await shot('u-fight');
  await page.evaluate(() => { window.__frontLook.fill = 0; });
  await shot('u-fight-nofill');
  await page.evaluate(() => { window.__frontLook.fill = 1; });
  q = await state();
  const ours = q.front.tanks.filter(t => t.side === 'ours' && t.hp > 0 && !t.isOnRoad), theirs = q.front.tanks.filter(t => t.side === 'theirs' && t.hp > 0);
  let best = null;
  for (const a of ours) for (const b of theirs) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (!best || d < best.d) best = { d, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  if (best) await lookAt([best.x, best.y, Number(process.env.CLOSE ?? 480)]);
  await shot('u-close');
  if (!process.env.STILLS) {
    await lookAt(opening);
    const shots = [];
    for (let i = -LEAD; i < FRAMES; i++) {
      await runTo(FIGHT + (i + LEAD + 1) / FPS);
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      shots.push(await page.screenshot({ type: 'jpeg', quality: 95 }));
    }
    const small = await Promise.all(shots.map(b => sharp(b).resize(800).raw().toBuffer({ resolveWithObject: true })));
    const { width, height, channels } = small[0].info, loop = [];
    for (let j = 0; j < FRAMES; j++) {
      const now = small[j + LEAD].data, k = j - (FRAMES - LEAD);
      // (The loop's last frames fade into the ones before its first.)
      if (k < 0) { loop.push(now); continue; }
      const before = small[k].data, t = (k + 1) / (LEAD + 1), mixed = Buffer.alloc(now.length);
      for (let b = 0; b < now.length; b++) mixed[b] = Math.round(now[b] * (1 - t) + before[b] * t);
      loop.push(mixed);
    }
    await sharp(Buffer.concat(loop), { raw: { width, height: height * FRAMES, channels, pageHeight: height } }).webp({ quality: 82, effort: 4, loop: 0, delay: Array(FRAMES).fill(Math.round(1000 / FPS)) }).toFile(join(out, 'u-loop.webp'));
    console.log('frontZoneShots: u-loop.webp');
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
