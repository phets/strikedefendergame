/**
 * The front line beyond the battle, pictured (in the strike video game; src/ui/frontRuns.ts): each front try-out
 * mission served by vite, headless on the GPU, from its opening camera at about 0:05, then pulled back so the line is
 * seen running to the picture's edge, then close on each end of the battle's line where it joins its run, and the
 * left end again later in the fight (the end stretch has moved: the run swings back onto the standing line).
 *
 *   node tools/frontLookShots.mjs <out folder> [missions, e.g. front-1,front-2,front-3]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], missions = (process.argv[3] ?? 'front-1,front-2,front-3').split(',');
if (!out) throw new Error('frontLookShots: node tools/frontLookShots.mjs <out folder> [missions]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const [width, height] = (process.env.VIEW ?? '1600x900').split('x').map(Number);
  for (const mission of missions) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => { console.error(`frontLookShots: page error: ${e}`); code = 1; });
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`frontLookShots: ${m.text().slice(0, 300)}`); });
    await page.goto(`${origin}look/game.html?mission=${mission}${process.env.QUERY ? `&${process.env.QUERY}` : ''}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
    /** A shot named `name` once the battle's clock is past `at` s, looking at `look` ([x, y, dist]) when given. */
    const shot = async (name, at, look) => {
      await page.waitForFunction(t => window.__strike.time() >= t, at, { timeout: 240000, polling: 50 });
      if (look) { await page.evaluate(q => window.__strike.lookAtPoint(q[0], q[1], q[2]), look); await page.waitForTimeout(900); }
      await page.screenshot({ path: join(out, `${mission}-${name}.png`) });
      const front = await page.evaluate(() => window.__strike.front());
      console.log(`frontLookShots: ${mission} ${name} at ${(await page.evaluate(() => window.__strike.time())).toFixed(1)} lines ${front.stretches.map(q => Math.round(q.line))}`);
    };
    await shot('opening', 5);
    const home = await page.evaluate(() => window.__strike.front()), n = home.stretches.length, first = home.stretches[0], last = home.stretches[n - 1], mid = home.stretches[Math.floor(n / 2)].mid;
    // (Each end of the battle's line: its end stretch's middle carried half a stretch on.)
    const endOf = (s, t) => [s.mid.x + (s.mid.x - t.mid.x) / 2, s.mid.y + (s.mid.y - t.mid.y) / 2];
    await shot('pulled-back', 0, [mid.x, mid.y, Number(process.env.FAR ?? 4200)]);
    await shot('join-left', 0, [...endOf(first, home.stretches[1]), 420]);
    await shot('join-right', 0, [...endOf(last, home.stretches[n - 2]), 420]);
    if (process.env.LATER) {
      await shot('join-left-later', Number(process.env.LATER), [...endOf(first, home.stretches[1]), 520]);
      await shot('pulled-back-later', 0, [mid.x, mid.y, 2600]);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
