/**
 * ULSTER's push along the road to NW Geisa pictured and checked (in the strike video game; src/rules/frontPush.ts,
 * src/rules/frontLimit.ts; the owner's drawing of 2026-12-20). The look's page served by vite, headless on the GPU,
 * opened on geisa-nw (a save with Geisa done), its battle run at the checks' fast clock with no calls of ours; every
 * two seconds of the page our tanks are read (`__strike.front()`), and the run notes any of ours beyond the limit of
 * advance (the mission's `front.limit`) and where the push's tanks (`q<n>-<j>`) stand. Shots:
 *
 * - `drawn`: at the start, from the owner's own camera (fitted to his screenshot): OBJ NW GEISA and the road's chevrons;
 * - `column`: the push's first tanks on the road through the south woods, from 900 m;
 * - `posts`: later (or once the battle is over, `stoodAt` in the report), the owner's camera again, the posts along
 *   the road;
 * - `posts-road`, `posts-nw`: the road and NW Geisa from 650 m (play distance).
 *
 *   node tools/pushShots.mjs <out folder>
 *
 * Writes `<out>/geisa-nw-<shot>.png` and `<out>/report.json`.
 *
 * @module
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const [out] = process.argv.slice(2);
if (!out) throw new Error('pushShots: node tools/pushShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
const mission = JSON.parse(readFileSync('src/missions/geisa/m2.json', 'utf8')), limit = mission.front.limit;
/** The owner's camera when he drew on ULSTER (fitted to his screenshot, 2000 x 945). */
const OWNER = { at: { x: 294, y: -3694 }, az: -0.004, el: 0.777, dist: 2080 };
/** When each later shot is taken, game time, s. */
const COLUMN_S = 170, POSTS_S = 215;

/** Whether (x, y) lies inside the outline `pts` (the even-odd count). */
function isInside(pts, x, y) {
  let isIn = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if (pts[i][1] > y !== pts[j][1] > y && x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) isIn = !isIn;
  return isIn;
}

const { server, origin } = await startVite({ hmr: false });
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { beyond: [], push: {}, samples: 0, errors: [], shots: {} };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 2000, height: 945 } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?rung=4&testSpeed=16&mission=geisa-nw`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 240000 });
  const shot = async (name, look) => {
    await page.evaluate(look);
    await page.waitForTimeout(1500);
    const path = join(out, `geisa-nw-${name}.png`);
    await page.screenshot({ path });
    report.shots[name] = { path, time: await page.evaluate(() => window.__strike.time()) };
  };
  await shot('drawn', `window.__strike.lookFrom(${JSON.stringify(OWNER)})`);
  await page.evaluate(() => window.__strike.setSpeed(4));
  /** The battle paused (`want` true) or running, by the space bar, pressed only when it is not so already. */
  const pausedTo = async want => { if ((await page.evaluate(() => window.__strike.isPaused())) !== want) await page.keyboard.press('Space'); };
  /** Runs the battle to game time `t`, reading our tanks every two seconds. */
  const runTo = async t => {
    let was = -1, still = 0;
    while ((await page.evaluate(() => window.__strike.time())) < t) {
      await pausedTo(false);
      await page.waitForTimeout(2000);
      const r = await page.evaluate(() => ({ time: window.__strike.time(), tanks: (window.__strike.front()?.tanks ?? []).filter(q => q.side === 'ours' && q.hp > 0) }));
      report.samples++;
      // (A battle over, won or lost, stands still: the run stops there.)
      still = r.time === was ? still + 1 : 0;
      was = r.time;
      if (still >= 3) { report.stoodAt = r.time; return; }
      for (const q of r.tanks) {
        if (isInside(limit, q.x, q.y)) report.beyond.push(`${q.id} (${q.x.toFixed(0)}, ${q.y.toFixed(0)}) ${r.time.toFixed(1)} s`);
        if (q.id[0] === 'q') (report.push[q.id] ??= []).push([+r.time.toFixed(1), Math.round(q.x), Math.round(q.y), q.isOnRoad ? 'road' : 'post']);
      }
    }
  };
  await runTo(COLUMN_S);
  await pausedTo(true);
  await shot('column', () => window.__strike.lookAtPoint(-450, -3930, 900));
  await runTo(POSTS_S);
  await pausedTo(true);
  await shot('posts', `window.__strike.lookFrom(${JSON.stringify(OWNER)})`);
  await shot('posts-road', () => window.__strike.lookAtPoint(-300, -3900, 650));
  await shot('posts-nw', () => window.__strike.lookAtPoint(300, -3900, 650));
  report.objectives = await page.evaluate(() => window.__strike.objectives());
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
console.log(`pushShots: ${report.samples} samples, ${report.beyond.length} beyond the limit, push tanks ${Object.keys(report.push).join(' ')}, ${report.errors.length} page errors`);
process.exit(code || (report.beyond.length ? 1 : 0));
