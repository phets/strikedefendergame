/**
 * The marks' pictures (a video game's interface, src/ui/marks.ts): the game on the look (dist/strikedefendergame-look.html,
 * tools/lookGame.mjs), opened from disk in headless Chrome on the GPU as the smoke does, in style <style>, played until
 * the first column is near the position, all at 1280 × 720:
 *
 * - with a call being drawn ahead of the column, from near and from far, the position, a prepared spot, the column and
 *   the call in view (<prefix>-near-1280.png, <prefix>-far-1280.png);
 * - with three calls ordered and on their way (<prefix>-queue-1280.png);
 * - from close to the position's post (<prefix>-nearpost-1280.png).
 *
 *   node tools/marksShots.mjs <style> <prefix>
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const [style, prefix] = process.argv.slice(2);
if (!style || !prefix) throw new Error('marksShots: node tools/marksShots.mjs <style> <prefix>');
/** How far ahead of the column the call is drawn, as the seconds it drives there. */
const AHEAD_S = Number(process.env.MARKS_AHEAD ?? 22);
/** The camera's distance for the pictures, m: near, far, and close to the post. */
const NEAR = Number(process.env.MARKS_NEAR ?? 620), FAR = Number(process.env.MARKS_FAR ?? 1500), POST = Number(process.env.MARKS_POST ?? 300);
// The camera looks at the middle between the position and the first prepared spot (src/balance.json).
// (The prepared spots went with the paratroopers, 2026-11-28: the old first spot's place, south-west of the position.)
const table = JSON.parse(readFileSync('src/balance.json', 'utf8')), spot = table.spots?.[0] ?? { x: table.position.x - 177, y: table.position.y - 252 };
const mid = { x: (table.position.x + spot.x) / 2, y: (table.position.y + spot.y) / 2 };
// (MARKS_QUERY: more of the address, such as `&glow=1` or `&rung=5`.)
const url = `${lookFileUrl(process.env.SMOKE_FILE ?? 'dist/strikedefendergame-look.html')}?mission=free&cash=20000&style=${style}${process.env.MARKS_QUERY ?? ''}`;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.error(`marksShots: page error: ${e}`));
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  // The picture's own debug readout (top left) is not the HUD's: out of the pictures.
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
  const shot = async name => { await page.screenshot({ path: `${prefix}-${name}-1280.png` }); console.log(`marksShots: ${prefix}-${name}-1280.png`); };
  const lookAt = (at, dist) => page.evaluate(([p, d]) => window.__strike.lookAtPoint(p.x, p.y, d), [at, dist]);
  // Two more flights for the queue's picture, bought as a player does (they arrive while the column drives up).
  /** Closes the shelf's store if it's still open (it closes itself when the shelf's last empty stand fills; an Escape
   * then would open the pause panel and stop the clock). */
  const closeStore = async () => { if (await page.locator('[data-store]:visible').count()) await page.keyboard.press('Escape'); };
  // (The shelf's store, risen from its last stand, empty while the shelf has room; the request tray is gone, Wave 0.)
  for (const id of ['pig', 'buff']) {
    if (!(await page.locator('[data-store]:visible').count())) {
      await page.locator('[data-stand="5"]').dispatchEvent('pointerdown');
      await page.waitForTimeout(500);
    }
    await page.locator(`[data-store="buy-${id}"]`).dispatchEvent('pointerdown');
    await page.waitForTimeout(300);
  }
  await closeStore();
  await page.keyboard.press('BracketRight');
  await page.keyboard.press('BracketRight');
  // Until the column's lead is in the near view.
  const inView = () => page.evaluate(([at, near]) => {
    window.__strike.lookAtPoint(at.x, at.y, near);
    const lead = window.__strike.aheadOfLead(0)?.b;
    return !!lead && lead.isVisible && lead.x > 140 && lead.x < innerWidth - 140 && lead.y > 200 && lead.y < innerHeight - 190;
  }, [mid, NEAR]);
  const until = Date.now() + 240000;
  while (!(await inView())) { if (Date.now() > until) throw new Error('marksShots: the column never came near the position'); await page.waitForTimeout(100); }
  await page.keyboard.press('BracketLeft');
  await page.keyboard.press('BracketLeft');
  console.log(`marksShots: the look's rung ${await page.evaluate(() => window.__look?.rung)}, low graphics ${await page.evaluate(() => document.documentElement.dataset.lowgfx !== undefined)}`);
  await page.evaluate(() => window.__strike.pick(0));
  // The call drawn from the lead on along its road and held (not let go): the press, then the drag.
  const line = await page.evaluate(s => window.__strike.aheadOfLead(s), AHEAD_S);
  if (!line) throw new Error('marksShots: no column to draw a call ahead of');
  const along = t => [line.a.x + (line.b.x - line.a.x) * t, line.a.y + (line.b.y - line.a.y) * t];
  await page.mouse.move(...along(0.2));
  await page.mouse.down();
  await page.mouse.move(...along(0.72), { steps: 6 });
  for (const [name, dist] of [['near', NEAR], ['far', FAR]]) {
    await lookAt(mid, dist);
    await page.waitForTimeout(700);
    await shot(name);
  }
  // The call ordered (the release), and two more after it (a cluster over the meadow, a stick over the wood), the
  // pointer then moved off them: three on their way, the newest showing its window, the others their seconds.
  await lookAt(mid, NEAR);
  await page.mouse.up();
  await page.waitForTimeout(200);
  for (const [type, from, to] of [['buff', [250, 330], [470, 250]], ['pig', [830, 470], [980, 400]]]) {
    if (!(await page.evaluate(t => window.__strike.pickType(t), type))) { console.error(`marksShots: no ${type} in the fleet`); continue; }
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(120);
  }
  await page.mouse.move(1150, 330);
  await page.waitForTimeout(450);
  await shot('queue');
  // The position from close to its post.
  await lookAt(table.position, POST);
  await page.waitForTimeout(700);
  await shot('nearpost');
} finally {
  await browser.close();
}
