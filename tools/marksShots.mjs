// The marks' pictures (a video game's interface, src/ui/marks.ts): the game on the look (dist/strikedefendergame-look.html,
// tools/lookGame.mjs), opened from disk in headless Chrome on the GPU as the smoke does, in style <style>, played until
// the first column is near the position, with a call being drawn ahead of it: pictured at 1280 × 720 from
// near and from far, the position, a prepared spot, the column and the call in view.
//
//   node tools/marksShots.mjs <style> <prefix>     writes <prefix>-near-1280.png and <prefix>-far-1280.png
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [style, prefix] = process.argv.slice(2);
if (!style || !prefix) throw new Error('marksShots: node tools/marksShots.mjs <style> <prefix>');
/** How far ahead of the column the call is drawn, as the seconds it drives there. */
const AHEAD_S = Number(process.env.MARKS_AHEAD ?? 22);
/** The camera's distance for the two pictures, m. */
const NEAR = Number(process.env.MARKS_NEAR ?? 620), FAR = Number(process.env.MARKS_FAR ?? 1500);
// The camera looks at the middle between the position and the first prepared spot (src/balance.json).
const table = JSON.parse(readFileSync('src/balance.json', 'utf8')), spot = table.spots[0];
const mid = { x: (table.position.x + spot.x) / 2, y: (table.position.y + spot.y) / 2 };
const url = `${pathToFileURL(resolve(process.env.SMOKE_FILE ?? 'dist/strikedefendergame-look.html')).href}?mission=free&cash=20000&style=${style}`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.error(`marksShots: page error: ${e}`));
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  // The picture's own debug readout (top left) is not the HUD's: out of the pictures.
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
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
  await page.evaluate(() => window.__strike.pick(0));
  // The call drawn from the lead on along its road and held (not let go): the press, then the drag.
  const line = await page.evaluate(s => window.__strike.aheadOfLead(s), AHEAD_S);
  if (!line) throw new Error('marksShots: no column to draw a call ahead of');
  const along = t => [line.a.x + (line.b.x - line.a.x) * t, line.a.y + (line.b.y - line.a.y) * t];
  await page.mouse.move(...along(0.2));
  await page.mouse.down();
  await page.mouse.move(...along(0.72), { steps: 6 });
  for (const [name, dist] of [['near', NEAR], ['far', FAR]]) {
    await page.evaluate(([at, d]) => window.__strike.lookAtPoint(at.x, at.y, d), [mid, dist]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${prefix}-${name}-1280.png` });
    console.log(`marksShots: ${prefix}-${name}-1280.png`);
  }
  await page.mouse.up({ button: 'right' }).catch(() => {});
} finally {
  await browser.close();
}
