/**
 * The front mission pictured in the game (a video game; src/rules/front.ts, the build plan's G1 to G3): the look's
 * page served by vite (closed at the end), headless on the GPU, opened on the try-out link `?mission=front-1` and
 * played for about 110 s of battle: the two lines at the start, a battery's call on one stretch of the enemy's line
 * (so that stretch has more of ours and moves), then the fight shot from the opening camera and close up as tanks
 * fire, are hurt, are knocked out and leave wrecks, and the stretch goes forward. Each shot's game time and the
 * front's counts and lines are in report.json. With them, the marks of the held ground and each stretch's flow
 * (src/ui/frontMarks.ts); BACK=1 calls a battery on our own line of stretch 3 too, so it is pushed back.
 *
 *   node tools/frontShots.mjs <out folder> [query, e.g. rung=4]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? '';
if (!out) throw new Error('frontShots: node tools/frontShots.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { query, shots: [], errors: [] };
let code = 0;
try {
  const [width, height] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`frontShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`frontShots: ${m.text().slice(0, 400)}`); } });
  await page.goto(`${origin}look/game.html?mission=front-1${query ? `&${query}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const home = await page.evaluate(() => window.__strike.front());
  /** A shot named `name` once the battle's clock is past `at` s: from the opening camera, or `dist` m over stretch
   * `k`'s middle between the two lines. */
  const shot = async (name, at, k, dist) => {
    await page.waitForFunction(t => window.__strike.time() >= t, at, { timeout: 180000, polling: 100 });
    const front = await page.evaluate(() => window.__strike.front());
    if (k !== undefined) {
      const q = front.stretches[k];
      await page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), [(q.mid.x + q.ahead.x) / 2, (q.mid.y + q.ahead.y) / 2, dist]);
    } else await page.evaluate(([x, y]) => window.__strike.lookAtPoint(x, y, 1500), [(home.stretches[2].mid.x + home.stretches[2].ahead.x) / 2, home.stretches[2].mid.y]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const row = { name, time: await page.evaluate(() => window.__strike.time()), ours: front.ours, theirs: front.theirs, lines: front.stretches.map(q => Math.round(q.line)), flows: front.stretches.map(q => q.flow) };
    report.shots.push(row);
    console.log(`frontShots: ${JSON.stringify(row)}`);
  };
  await shot('00-overview', 2);
  await shot('01-lines-close', 3, 2, 420);
  // A heavy battery's call along stretch 1's enemy line: that stretch then has more of ours.
  const e = home.stretches[1].ahead, called = await page.evaluate(([x, y]) => window.__strike.strikeLine('heavy', { x, y: y + 70 }, { x, y: y - 70 }), [e.x, e.y]);
  console.log(`frontShots: the call given ${called}`);
  // (BACK=1: a battery's call on our own line of stretch 3 as well, so that stretch has fewer of ours and is pushed
  // back: the red flow mark, src/ui/frontMarks.ts.)
  if (process.env.BACK) {
    const o = home.stretches[3].mid, back = await page.evaluate(([x, y]) => window.__strike.strikeLine('heavy', { x, y: y + 70 }, { x, y: y - 70 }), [o.x, o.y]);
    console.log(`frontShots: the call on our line given ${back}`);
  }
  await shot('02-firing-close', 22, 2, 300);
  await shot('03-stretch-moving', 40, 1, 420);
  await shot('04-overview', 50);
  await shot('05-hurt-close', 60, 3, 260);
  await shot('06-knocked-out', 74, 3, 300);
  await shot('07-wrecks-close', 84, 2, 260);
  await shot('08-overview', 95);
  await shot('09-advance-close', 105, 1, 420);
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
