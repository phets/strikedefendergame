// The HUD's pictures (a video game): the game on the look (dist/strikedefendergame-look.html, tools/lookGame.mjs), opened
// from disk in headless Chrome on the GPU as the smoke does, pictured with the request tray open and money for some of it only, then played into the HUD's worst case (a full rack: six flights
// and two batteries; one picked, strikes on their way, some waiting, the last one bought still coming), then pictured
// at 1280 × 720 and 1920 × 1080.
//
// Last, staged (window.__strike): a flight shot down, and the loss a pass being drawn would cost (<prefix>-lost-…).
//
//   node tools/hudShots.mjs <prefix>     writes <prefix>-1280.png, <prefix>-1920.png and <prefix>-tray-1280.png, -1920.png
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const prefix = process.argv[2];
if (!prefix) throw new Error('hudShots: node tools/hudShots.mjs <prefix>');
// The endless battle (`?mission=free`), with money for the whole roster; HUD_STYLE names the HUD's style (`?style=`).
const file = pathToFileURL(resolve(process.env.SMOKE_FILE ?? 'dist/strikedefendergame-look.html')).href, style = process.env.HUD_STYLE ? `&style=${process.env.HUD_STYLE}` : '';
const url = `${file}?mission=free&cash=20000${style}`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.error(`hudShots: page error: ${e}`));
  // HUD_MISSION: a real mission played live for a while (its own stars in the objectives), pictured at 1280 x 720.
  if (process.env.HUD_MISSION) {
    await page.goto(`${file}?mission=${process.env.HUD_MISSION}${style}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
    await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
    await page.keyboard.press('BracketRight');
    await page.keyboard.press('BracketRight');
    await page.waitForFunction(s => window.__strike.time() > s, Number(process.env.HUD_MISSION_S ?? 40), { timeout: 180000 });
    await page.keyboard.press('BracketLeft');
    await page.keyboard.press('BracketLeft');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${prefix}-1280.png` });
    console.log(`hudShots: ${prefix}-1280.png`);
    await browser.close();
    process.exit(0);
  }
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  // The picture's own debug readout (top left) is not the HUD's: out of the pictures.
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
  // HUD_FLAT: the HUD alone over a flat ground (to compare two builds' HUDs point by point).
  if (process.env.HUD_FLAT) await page.addStyleTag({ content: 'canvas, .overlay { visibility: hidden !important; } body { background: #5b6f4c !important; }' });
  /** Buys shop item `id` as a player does (the shop is opened first where it is a tray). */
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
  // First the start: two flights only.
  await page.waitForTimeout(600);
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${prefix}-two-${w}.png` });
    console.log(`hudShots: ${prefix}-two-${w}.png`);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  // First the tray's worst case: money for some items only (the rest struck, their shortfall shown).
  await page.evaluate(() => window.__strike.setMoney(900));
  await page.locator('.request').click();
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${prefix}-tray-${w}.png` });
    console.log(`hudShots: ${prefix}-tray-${w}.png`);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.__strike.setMoney(20000));
  await page.waitForTimeout(200);
  for (const id of process.env.HUD_FINAL || process.env.HUD_OBJECTIVES ? ['viper', 'pig', 'weasel'] : ['viper', 'pig', 'buff', 'weasel', 'heavy']) await buy(id);
  await page.keyboard.press('Escape');
  await page.keyboard.press('BracketRight');
  await page.keyboard.press('BracketRight');
  // Until the column is on the road and everything bought has arrived.
  await page.waitForFunction(() => window.__strike.time() > 45, null, { timeout: 120000 });
  await page.keyboard.press('BracketLeft');
  await page.keyboard.press('BracketLeft');
  // Two strikes ordered ahead of the column's lead: the light battery's, then the first flight's.
  for (const k of [1, 0]) {
    await page.evaluate(n => window.__strike.pick(n), k);
    const line = await page.evaluate(() => { window.__strike.lookAtLead(); return window.__strike.aheadOfLead(); });
    if (!line) continue;
    await page.mouse.move(line.a.x, line.a.y);
    await page.mouse.down();
    await page.mouse.move(line.b.x, line.b.y, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(2500);
  }
  if (!process.env.HUD_FINAL && !process.env.HUD_OBJECTIVES) { await buy('cobra'); await page.keyboard.press('Escape'); }
  await page.evaluate(() => window.__strike.pick(2));
  await page.mouse.move(900, 300);
  await page.waitForTimeout(1500);
  // HUD_OBJECTIVES: the battle live with the mission's stars staged: one open, one met, one failed.
  if (process.env.HUD_OBJECTIVES) {
    await page.evaluate(() => window.__strike.stageStars([
      { id: 'win', picto: 'cond-position', label: 'HOLD', target: 'TO END', now: '100 %', state: 'open' },
      { id: 'thrift', picto: 'cond-thrift', label: 'SPEND', target: '\u2264 $500', now: '$300', state: 'met' },
      { id: 'aaQuick', picto: 'cond-airdefence', label: 'AA DOWN', target: '\u2264 45 s', now: '52', state: 'failed' },
    ]));
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${prefix}-objectives-${w}.png` });
      console.log(`hudShots: ${prefix}-objectives-${w}.png`);
    }
    await browser.close();
    process.exit(0);
  }
  // HUD_FINAL: the walk a player takes, at both sizes: the battle live, the stores open, the same paused, the pause
  // panel. (Money for some of the stores only, so every state of an item shows.)
  if (process.env.HUD_FINAL) {
    const shoot = async name => {
      for (const [w, h] of [[1280, 720], [1920, 1080]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${prefix}-${name}-${w}.png` });
        console.log(`hudShots: ${prefix}-${name}-${w}.png`);
      }
      await page.setViewportSize({ width: 1280, height: 720 });
    };
    await page.evaluate(() => window.__strike.setMoney(900));
    await shoot('live');
    await page.locator('.request').click();
    await shoot('stores');
    await page.keyboard.press('Space');
    await shoot('stores-paused');
    await page.keyboard.press('Escape');
    await page.locator('.hud .menu').click();
    await shoot('pause');
    await browser.close();
    process.exit(0);
  }
  // Live first (the HUD over the world as it is played), then paused.
  await page.screenshot({ path: `${prefix}-live-1280.png` });
  console.log(`hudShots: ${prefix}-live-1280.png`);
  await page.keyboard.press('Space');
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${prefix}-${w}.png` });
    console.log(`hudShots: ${prefix}-${w}.png`);
  }
  // The pause panel, opened by the clock's menu cap.
  await page.locator('.hud .menu').click();
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${prefix}-pause-${w}.png` });
    console.log(`hudShots: ${prefix}-pause-${w}.png`);
  }
  await page.locator('.hud .menu').click();
  await page.keyboard.press('Space');
  // Staged: a flight shot down, and the loss a pass being drawn would cost the picked one.
  await page.evaluate(() => { window.__strike.shootDown(4); window.__strike.pick(2); window.__strike.stageForecast(30); });
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(800);
    // (Money arriving, so its sign shows.)
    await page.evaluate(() => window.__strike.setMoney(window.__strike.money() + 150));
    await page.waitForTimeout(260);
    await page.screenshot({ path: `${prefix}-lost-${w}.png` });
    console.log(`hudShots: ${prefix}-lost-${w}.png`);
  }
  // Last, the screen between missions: the page opened with no mission.
  await page.goto(`${file}?x=1${style}`, { waitUntil: 'load', timeout: 180000 });
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${prefix}-chapter-${w}.png` });
    console.log(`hudShots: ${prefix}-chapter-${w}.png`);
  }
} finally {
  await browser.close();
}
