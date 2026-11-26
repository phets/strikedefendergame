// The owner's path, in the check (a video game): the look's one file (dist/strikedefendergame-look.html, built by
// tools/lookGame.mjs) opened from disk with no query, as the owner opens it: the chapter screen must show with nothing
// over it (the loading screen gone), its first mission's tile must start the battle, and the battle's clock must run.
// Any page error or any request that fails (a file the one-file build left outside, as the HUD's plates once were)
// fails it. Needs packed/ (npm run pack:assets); where it is missing it says so and passes, since a clone without the
// packed assets cannot build the look. Pictures of both screens go to dist/ for whoever wants to look.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

if (!existsSync('packed')) {
  console.log('smoke:owner SKIPPED: no packed/ here (npm run pack:assets), so the look file cannot be built');
  process.exit(0);
}
const started = Date.now();
execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errors.push(`page error: ${String(e)}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('requestfailed', r => errors.push(`failed request: ${r.url().slice(0, 160)}`));
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 180000 });
  // The chapter screen, uncovered: the next mission's tile is seen in the picture itself (a cover that lets clicks
  // through, as the loading screen does, hides it from the page's hit tests but not from the eye): its lit border's
  // colour, read from a screenshot of the tile, must be there.
  await page.waitForSelector('.outer .tile.next', { timeout: 180000 });
  await page.waitForTimeout(500);
  const box = await (await page.$('.outer .tile.next')).boundingBox();
  const shot = (await page.screenshot({ clip: box })).toString('base64');
  const lit = await page.evaluate(async ({ png, colour }) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, [r0, g0, b0] = colour.match(/\w\w/g).map(h => parseInt(h, 16));
    let n = 0;
    for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - r0) + Math.abs(d[k + 1] - g0) + Math.abs(d[k + 2] - b0) < 60) n++;
    return n / (d.length / 4);
  }, { png: shot, colour: await page.evaluate(() => getComputedStyle(document.querySelector('.outer .tile.next')).borderTopColor.match(/\d+/g).slice(0, 3).map(v => Number(v).toString(16).padStart(2, '0')).join('')) });
  if (lit < 0.02) errors.push(`the chapter screen is covered: its lit tile is not seen (${(lit * 100).toFixed(1)} % of its pixels in its border's colour)`);
  await page.screenshot({ path: 'dist/smoke-owner-chapter.png' });
  await page.click('.outer .tile.next');
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 180000 });
  const t1 = await page.evaluate(() => window.__strike.time());
  await page.waitForTimeout(1500);
  const t2 = await page.evaluate(() => window.__strike.time()), url = page.url();
  if (!(t2 > t1)) errors.push(`the battle's clock does not run (${t1} -> ${t2})`);
  if (!/[?&]mission=/.test(url)) errors.push(`the first tile did not start a mission (${url})`);
  await page.screenshot({ path: 'dist/smoke-owner-battle.png' });
  console.log(`smoke:owner chapter shown, ${url.replace(/.*\?/, '?')} running (${t1.toFixed(2)} -> ${t2.toFixed(2)} s), ${Math.round((Date.now() - started) / 1000)} s with the look's build`);
} catch (e) {
  errors.push(String(e));
} finally {
  await browser.close();
}
if (errors.length) {
  console.error(`smoke:owner FAILED:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log('smoke:owner ok');
