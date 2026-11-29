// The next wave's sign in the world (a video game): the game on the look (dist/strikedefendergame-look.html,
// tools/lookGame.mjs), opened from disk in headless Chrome on the GPU as the smoke does, a mission's first wave
// announced. Pictured: the sign at its entry near and far (its strip gold while the call is open), the pointer over
// the strip (the bonus shown), the entry off the screen (the edge plate), paused, and at 1366 × 768.
//
//   node tools/waveSignShots.mjs <prefix>     writes <prefix>-<name>-<w>.png
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const prefix = process.argv[2];
if (!prefix) throw new Error('waveSignShots: node tools/waveSignShots.mjs <prefix>');
const file = pathToFileURL(resolve(process.env.SMOKE_FILE ?? 'dist/strikedefendergame-look.html')).href;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => console.error(`waveSignShots: page error: ${e}`));
  await page.goto(`${file}?mission=${process.env.SIGN_MISSION ?? 'geisa-2'}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
  const shoot = async (name, w = 1920, h = 1080) => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${prefix}-${name}-${w}.png` });
    console.log(`waveSignShots: ${prefix}-${name}-${w}.png`);
  };
  // Live first (the gold strip as it is), then paused (the drained world).
  await page.evaluate(() => window.__strike.lookAtEntry(900));
  await shoot('live');
  await page.keyboard.press('Space');
  for (const [name, dist] of [['near', 900], ['far', 2600]]) { await page.evaluate(d => window.__strike.lookAtEntry(d), dist); await shoot(name); }
  // The pointer over the gold strip, when the call is open.
  await page.evaluate(() => window.__strike.lookAtEntry(900));
  await page.waitForTimeout(800);
  const strip = await page.evaluate(() => { const b = document.querySelector('[data-call="early"]'); const r = b?.getBoundingClientRect(); return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; });
  console.log(`waveSignShots: the strip ${strip ? 'pressable' : 'not open'}`);
  if (strip) { await page.mouse.move(strip.x, strip.y); await shoot('hover'); await page.mouse.move(10, 500); }
  await shoot('near', 1366, 768);
  // Off the screen: the camera turned away from the entry.
  await page.evaluate(() => window.__strike.lookAtPosition(1200));
  await shoot('edge');
  await shoot('edge', 1366, 768);
} finally {
  await browser.close();
}
