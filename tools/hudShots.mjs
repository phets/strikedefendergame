// The HUD's pictures (a video game): the game on the look (dist/strikedefendergame-look.html, tools/lookGame.mjs), opened
// from disk in headless Chrome on the GPU as the smoke does, pictured with the request tray open and money for some of it only, then played into the HUD's worst case (a full rack: six flights
// and two batteries; one picked, strikes on their way, some waiting, the last one bought still coming), then pictured
// at 1280 × 720 and 1920 × 1080.
//
//   node tools/hudShots.mjs <prefix>     writes <prefix>-1280.png, <prefix>-1920.png and <prefix>-tray-1280.png, -1920.png
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const prefix = process.argv[2];
if (!prefix) throw new Error('hudShots: node tools/hudShots.mjs <prefix>');
// The endless battle (`?mission=free`), with money for the whole roster.
const url = `${pathToFileURL(resolve(process.env.SMOKE_FILE ?? 'dist/strikedefendergame-look.html')).href}?mission=free&cash=20000`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.error(`hudShots: page error: ${e}`));
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  /** Buys shop item `id` as a player does (the shop is opened first where it is a tray). */
  const buy = async id => {
    if (!(await page.locator('.tray.open').count())) await page.locator('.request').click();
    await page.waitForTimeout(300);
    await page.locator(`.tray [data-id="buy-${id}"]`).click();
  };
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
  for (const id of ['viper', 'pig', 'buff', 'weasel', 'heavy']) await buy(id);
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
  await buy('cobra');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__strike.pick(2));
  await page.mouse.move(900, 300);
  await page.waitForTimeout(1500);
  await page.keyboard.press('Space');
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${prefix}-${w}.png` });
    console.log(`hudShots: ${prefix}-${w}.png`);
  }
} finally {
  await browser.close();
}
