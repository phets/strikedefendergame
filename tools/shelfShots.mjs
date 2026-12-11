/**
 * The unit shelf's pictures (a video game): the game on the look (dist/strikedefendergame-look.html, tools/lookGame.mjs),
 * opened from disk in headless Chrome on the GPU as the smoke does, played into the shelf's busy case: four units, one
 * away on a strike, one picked and damaged, one lost; the money's counters and the mission's four stars (open, met, failed) staged.
 * Pictured whole and the shelf close up, at 1920 × 1080 and 1366 × 768; first the store, opened from an empty stand.
 *
 *   node tools/shelfShots.mjs <prefix>     writes <prefix>-<w>.png and <prefix>-<w>-shelf.png
 *
 * In the environment: `SHELF_MISSION` (default geisa-south: its shop sells the HOG and the LIGHT), `SHELF_BUY` (the
 * items bought, default hog,light), `SHELF_AWAY` (the stands sent off, default 0), `SHELF_LOST`, `SHELF_HURT`,
 * `SHELF_PICK` (the stands lost, damaged and picked: 3, 2, 2), `SHELF_HP`, `SMOKE_FILE`.
 *
 * @module
 */
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const prefix = process.argv[2];
if (!prefix) throw new Error('shelfShots: node tools/shelfShots.mjs <prefix>');
const file = lookFileUrl(process.env.SMOKE_FILE ?? 'dist/strikedefendergame-look.html');
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
/** The stars staged: the win open, one met, one failed, one open. */
const STARS = [
  { id: 'win', picto: 'cond-position', label: 'HOLD', target: 'TO END', now: '2/6', state: 'open' },
  { id: 'thrift', picto: 'cond-thrift', label: 'SPEND', target: '\u2264 $3500', now: '$1200', state: 'met' },
  { id: 'aaQuick', picto: 'cond-airdefence', label: 'AA DOWN', target: '\u2264 45 s', now: '52 s', state: 'failed' },
  { id: 'noLoss', picto: 'cond-aircraft', label: 'NO LOSS', target: '\u2264 1 LOST', now: '1 LOST', state: 'open' },
];
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => console.error(`shelfShots: page error: ${e}`));
  page.on('console', m => { if (/shelf/i.test(m.text())) console.log(`page: ${m.text()}`); });
  await page.goto(`${file}?mission=${process.env.SHELF_MISSION ?? 'geisa-south'}&cash=20000`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
  /** Buys shop item `id` as a player does: an empty stand of the shelf pressed (the store rising), then the item. */
  const buy = async id => {
    if (!(await page.locator('[data-store]:visible').count())) {
      // (The last stand: empty while the shelf has room.)
      await page.locator('[data-stand="5"]').dispatchEvent('pointerdown');
      await page.waitForTimeout(500);
    }
    await page.locator(`[data-store="buy-${id}"]`).dispatchEvent('pointerdown');
    await page.waitForTimeout(300);
  };
  // The store first, opened from an empty stand with money for some of it only (the rest unpainted, their prices red).
  await page.evaluate(() => window.__strike.setMoney(900));
  await page.locator('[data-stand="5"]').dispatchEvent('pointerdown');
  for (const [w, h] of [[1920, 1080], [1366, 768]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${prefix}-store-${w}.png` });
    console.log(`shelfShots: ${prefix}-store-${w}.png`);
  }
  // A refusal (an unpainted one pressed) and a purchase, mid-motion.
  await page.locator('[data-store="buy-buff"]').dispatchEvent('pointerdown').catch(() => undefined);
  await page.waitForTimeout(90);
  await page.screenshot({ path: `${prefix}-store-refused-1366.png` });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.evaluate(() => window.__strike.setMoney(20000));
  await page.waitForTimeout(400);
  for (const id of (process.env.SHELF_BUY ?? 'hog,light').split(',')) await buy(id);
  // (The store closed: time stands still while it is open, and the mission's bays may be fewer than the shelf's.)
  if (await page.locator('[data-store]:visible').count()) await page.keyboard.press('Escape');
  await page.keyboard.press('BracketRight');
  await page.keyboard.press('BracketRight');
  await page.waitForFunction(() => window.__strike.time() > 45, null, { timeout: 180000 });
  await page.keyboard.press('BracketLeft');
  await page.keyboard.press('BracketLeft');
  // Strikes ordered ahead of the column's lead (the stands SHELF_AWAY): away.
  for (const k of (process.env.SHELF_AWAY ?? '0').split(',').map(Number)) {
    await page.evaluate(n => window.__strike.pick(n), k);
    const line = await page.evaluate(() => { window.__strike.lookAtLead(); return window.__strike.aheadOfLead(); });
    if (!line) continue;
    await page.mouse.move(line.a.x, line.a.y);
    await page.mouse.down();
    await page.mouse.move(line.b.x, line.b.y, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(1500);
  }
  const stage = { lost: Number(process.env.SHELF_LOST ?? 3), hurt: Number(process.env.SHELF_HURT ?? 2), pick: Number(process.env.SHELF_PICK ?? 2) };
  await page.evaluate(([stars, hp, at]) => { const s = window.__strike; s.shootDown(at.lost); s.hurt(at.hurt, hp); s.setMoney(3500); s.stageStars(stars); s.pick(at.pick); }, [STARS, Number(process.env.SHELF_HP ?? 0.4), stage]);
  await page.mouse.move(960, 300);
  // Live first, then paused (the drained world and the console's grade).
  for (const [w, h, paused] of [[1920, 1080, ''], [1920, 1080, 'paused'], [1366, 768, 'paused']]) {
    if (paused && !(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('Space');
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(2500);
    const name = `${prefix}-${w}${paused ? '-paused' : ''}`, sh = Math.round(h * 0.2);
    await page.screenshot({ path: `${name}.png` });
    await page.screenshot({ path: `${name}-shelf.png`, clip: { x: 0, y: h - sh, width: Math.min(w, Math.round(sh * 6.2)), height: sh } });
    console.log(`shelfShots: ${name}.png`);
  }
} finally {
  await browser.close();
}
