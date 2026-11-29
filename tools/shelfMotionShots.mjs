// The unit shelf's motion in pictures (a video game): the look's one-file build (dist/strikedefendergame-look.html)
// opened headless on the GPU, a free battle bought into, then the shelf pictured close up through each moment: an
// aircraft picked (its lift-off and its flight), sent off (its launch off the screen's bottom), back (its return onto
// its rod) and reloading (low and dim, then its ready flash); a gun picked (its traverse and raise) and firing (its
// kick and puff). The moments read from the shelf's own window.__shelf (src/ui/shelf/shelf.ts).
//
//   node tools/shelfMotionShots.mjs <prefix>     writes <prefix>-<moment>-<ms>.png
//   SHELF_GUN_ONLY=1: the gun's moments only (its pick and its shot: the flash, the puff, the dust).
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const prefix = process.argv[2];
if (!prefix) throw new Error('shelfMotionShots: node tools/shelfMotionShots.mjs <prefix>');
const file = pathToFileURL(resolve(process.env.SMOKE_FILE ?? 'dist/strikedefendergame-look.html')).href;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
const W = 1366, H = 768, SH = Math.round(H * 0.22);
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error(`shelfMotionShots: page error: ${e}`));
  await page.goto(`${file}?mission=free&cash=20000`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10 && window.__shelf, null, { timeout: 180000 });
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
  const moments = () => page.evaluate(() => window.__shelf.moments());
  /** The shelf close up, `ms` after `name`'s moment began. */
  const shots = async (name, at, times) => {
    for (const ms of times) {
      const wait = at + ms - Date.now();
      if (wait > 0) await page.waitForTimeout(wait);
      await page.screenshot({ path: `${prefix}-${name}-${ms}.png`, clip: { x: 0, y: H - SH, width: Math.round(SH * 6.4), height: SH } });
    }
    console.log(`shelfMotionShots: ${prefix}-${name}-*.png`);
  };
  // (The PIG: one bomb, so it comes back empty and reloads on its stand.)
  for (const id of ['pig', 'heavy']) {
    if (!(await page.locator('[data-store]:visible').count())) { await page.locator('[data-stand="5"]').dispatchEvent('pointerdown'); await page.waitForTimeout(500); }
    await page.locator(`[data-store="buy-${id}"]`).dispatchEvent('pointerdown');
    await page.waitForTimeout(300);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('BracketRight');
  await page.waitForFunction(() => window.__strike.time() > 45, null, { timeout: 180000 });
  await page.keyboard.press('BracketLeft');
  await page.waitForFunction(() => window.__shelf.moments().every(m => !m.id || m.isOn || m.isGun), null, { timeout: 120000 }).catch(() => undefined);
  const list = await moments(), air = list.findIndex(m => /^pig/.test(m.id)), gun = list.findIndex(m => /^heavy/.test(m.id));
  /** An order ahead of the column's lead: a drag along it, as a player gives one. */
  const order = async () => {
    const line = await page.evaluate(() => { window.__strike.lookAtLead(); return window.__strike.aheadOfLead(); });
    if (!line) return false;
    await page.mouse.move(line.a.x, line.a.y); await page.mouse.down(); await page.mouse.move(line.b.x, line.b.y, { steps: 5 }); await page.mouse.up();
    return true;
  };
  // A gun picked (its traverse and raise), then firing (its kick and puff).
  if (gun >= 0) {
    let at = Date.now();
    await page.evaluate(n => window.__strike.pick(n), gun);
    await shots('gun-pick', at, [100, 250, 450]);
    const was = (await moments())[gun].firedAt;
    if (await order()) {
      const fired = await page.waitForFunction(([n, w]) => window.__shelf.moments()[n].firedAt !== w, [gun, was], { timeout: 60000, polling: 16 }).then(() => true, () => false);
      if (fired) { at = Date.now(); await shots('gun-fire', at, [20, 60, 120, 250, 450, 800, 1300]); } else console.log('shelfMotionShots: the gun did not fire');
    }
  }
  if (process.env.SHELF_GUN_ONLY) { await browser.close(); process.exit(0); }
  // An aircraft picked: its lift-off and flight.
  let at = Date.now();
  await page.evaluate(n => window.__strike.pick(n), air);
  await shots('pick', at, [80, 200, 400, 1200, 2000]);
  // Sent off: a strike ordered ahead of the column's lead.
  if (await order()) {
    await page.waitForFunction(n => window.__shelf.moments()[n].flight === 'launch', air, { timeout: 30000 });
    at = Date.now();
    await shots('launch', at, [100, 350, 600, 850, 1100]);
    // Back: at the top speed until it flies in, then reloading (low and dim) and ready.
    await page.keyboard.press('BracketRight');
    await page.waitForFunction(n => window.__shelf.moments()[n].flight === 'back', air, { timeout: 240000, polling: 16 });
    await page.keyboard.press('BracketLeft');
    at = Date.now();
    await shots('back', at, [80, 400, 800, 1150, 1450, 2200, 3200]);
    await page.keyboard.press('BracketRight');
    await page.waitForFunction(n => { const m = window.__shelf.moments()[n]; return m.now - m.readyAt < 0.2; }, air, { timeout: 240000, polling: 16 });
    at = Date.now();
    await shots('ready', at, [0, 150, 350, 900]);
    await page.keyboard.press('BracketLeft');
  }
} finally {
  await browser.close();
}
