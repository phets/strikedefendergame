/**
 * The front's "why here" comparison (in the strike video game; mock-ups only): each front try-out mission from its
 * opening camera at about 0:05, once for each look of `?frontlook=` given.
 *
 *   node tools/frontLookShots.mjs <out folder> [looks, e.g. 0,a,b,c,d] [missions, e.g. front-1,front-2]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], looks = (process.argv[3] ?? '0,a,b,c,d').split(','), missions = (process.argv[4] ?? 'front-1,front-2').split(',');
if (!out) throw new Error('frontLookShots: node tools/frontLookShots.mjs <out folder> [looks] [missions]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const [width, height] = (process.env.VIEW ?? '1600x900').split('x').map(Number);
  for (const mission of missions) for (const look of looks) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', e => { console.error(`frontLookShots: page error: ${e}`); code = 1; });
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`frontLookShots: ${m.text().slice(0, 300)}`); });
    await page.goto(`${origin}look/game.html?mission=${mission}&frontlook=${look}${process.env.QUERY ? `&${process.env.QUERY}` : ''}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
    await page.waitForFunction(t => window.__strike.time() >= t, Number(process.env.AT ?? 5), { timeout: 240000, polling: 50 });
    await page.screenshot({ path: join(out, `${look}-${mission}.png`) });
    console.log(`frontLookShots: ${look} ${mission} at ${await page.evaluate(() => window.__strike.time())}`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
