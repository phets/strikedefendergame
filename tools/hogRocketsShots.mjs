/**
 * The HOG's ROCKETS in battle (a video game; its tree's path A's second node): the look's page served by vite, headless
 * on the GPU, muted; front-1 played with the saved progress the shop leaves (`before`: nothing bought; `after`: the
 * standard, LONG RUN and ROCKETS), paused, the HOG picked and a strafe drawn across the enemy's line (`aim.png`), then
 * ordered and played on to its pass: paused as its first hit lands (`fire-0.png`), then frames as it goes on
 * (`fire-<k>.png`).
 *
 *   node tools/hogRocketsShots.mjs <out folder> [at, s, default 70]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], at = Number(process.argv[3] ?? 70);
/** The camera's distance over the enemy's line, m. */
const DIST = 700;
if (!out) throw new Error('hogRocketsShots: node tools/hogRocketsShots.mjs <out folder> [at]');
/** The saves: a progress with nothing bought, and with the HOG's path A bought to its second node. */
const SAVES = {
  before: { version: 1, currency: 0, unlocked: ['hog', 'light'], missions: {} },
  after: { version: 1, currency: 0, unlocked: ['hog', 'light'], missions: {}, trees: { hog: { standard: true, path: 'a', depth: 2 } } },
};
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const errors = [];
try {
  for (const [name, save] of Object.entries(SAVES)) {
    const dir = join(out, name);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    await context.addInitScript(s => { localStorage.setItem('strikedefender.progress.v1', s); }, JSON.stringify(save));
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
    await page.goto(`${origin}look/game.html?mission=front-1`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(t => (window.__strike?.time?.() ?? 0) >= t && !!window.__strike.front(), at, { timeout: 420000, polling: 250 });
    await page.keyboard.press('Space');
    await page.evaluate(() => { window.__strike.setMoney(9999); window.__strike.pickType('hog'); });
    await page.waitForTimeout(600);
    // (Close over the enemy's line: its middle tank, the camera DIST m off, the call drawn across its middle.)
    const p = await page.evaluate(d => {
      const t = window.__strike.front()?.tanks.filter(q => q.side === 'theirs') ?? [], mx = t.reduce((a, q) => a + q.x, 0) / t.length, my = t.reduce((a, q) => a + q.y, 0) / t.length;
      const mid = t.reduce((a, q) => (Math.hypot(q.x - mx, q.y - my) < Math.hypot(a.x - mx, a.y - my) ? q : a));
      window.__strike.lookAtPoint(mid.x, mid.y, d);
      return { x: mid.x, y: mid.y };
    }, DIST);
    await page.waitForTimeout(800);
    const q = await page.evaluate(({ x, y }) => window.__strike.screenOf(x, y), p) ?? { x: 800, y: 450 };
    await page.mouse.move(q.x - 220, q.y + 40, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(q.x + 220, q.y - 40, { steps: 20 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(dir, 'aim.png') });
    await page.mouse.up();
    // (Played on at x1 to its pass.)
    const bursts0 = await page.evaluate(() => window.__strike.census().bursts);
    await page.keyboard.press('Space');
    const t0 = await page.evaluate(() => window.__strike.time());
    await page.waitForFunction(([b, t]) => window.__strike.census().bursts > b || window.__strike.time() > t + 60, [bursts0, t0], { timeout: 240000, polling: 20 });
    const landed = await page.evaluate(() => window.__strike.time());
    console.log(`hogRocketsShots: ${name} hit at ${(landed - t0).toFixed(1)} s after the order`);
    // (Paused as the first hit lands: the later rockets still in the air; then on, a frame every 0.25 s.)
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(dir, 'fire-0.png') });
    await page.keyboard.press('Space');
    for (let k = 1; k < 5; k++) { await page.waitForTimeout(250); await page.screenshot({ path: join(dir, `fire-${k}.png`) }); }
    await context.close();
  }
} finally {
  console.log('hogRocketsShots: page errors', errors.length, errors.slice(0, 3).join(' / '));
  await browser.close();
  await server.close();
}
