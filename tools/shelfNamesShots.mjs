// The shelf's propellers, rotors and stores found under the names three's loader gives the near detail (a video game):
// the look's one-file build (dist/strikedefendergame-look.html) opened headless on the GPU, a free battle with a HOG, a
// COBRA and a HERK; the COBRA and the HERK picked, each pictured twice so their rotor and propellers are seen turned;
// the HOG sent off and pictured as it reloads, its stores popping back on the model shown. The counts each moment
// read from the shelf's own window.__shelf (src/ui/shelf/shelf.ts) are printed beside the pictures.
//
//   node tools/shelfNamesShots.mjs <prefix>     writes <prefix>-<moment>.png
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const prefix = process.argv[2];
if (!prefix) throw new Error('shelfNamesShots: node tools/shelfNamesShots.mjs <prefix>');
const file = pathToFileURL(resolve(process.env.SMOKE_FILE ?? 'dist/strikedefendergame-look.html')).href;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
const W = 1366, H = 768, SH = Math.round(H * 0.22);
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error(`shelfNamesShots: page error: ${e}`));
  await page.goto(`${file}?mission=free&cash=20000`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10 && window.__shelf, null, { timeout: 180000 });
  await page.addStyleTag({ content: 'body > div[style*="11px monospace"] { display: none !important; }' });
  const moments = () => page.evaluate(() => window.__shelf.moments());
  const shot = async name => {
    await page.screenshot({ path: `${prefix}-${name}.png`, clip: { x: 0, y: H - SH, width: Math.round(SH * 6.4), height: SH } });
    const line = (await moments()).filter(m => m.id).map(m => `${m.id} spins ${m.spins} stores ${m.storesShown}/${m.stores}`).join(', ');
    console.log(`shelfNamesShots: ${prefix}-${name}.png: ${line}`);
  };
  for (const id of ['cobra', 'c130']) {
    if (!(await page.locator('[data-store]:visible').count())) { await page.locator('[data-stand="5"]').dispatchEvent('pointerdown'); await page.waitForTimeout(500); }
    await page.locator(`[data-store="buy-${id}"]`).dispatchEvent('pointerdown');
    await page.waitForTimeout(300);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('BracketRight');
  await page.waitForFunction(() => window.__strike.time() > 45, null, { timeout: 180000 });
  await page.keyboard.press('BracketLeft');
  await page.waitForFunction(() => window.__shelf.moments().every(m => !m.id || m.isOn || m.isGun), null, { timeout: 120000 }).catch(() => undefined);
  const list = await moments(), at = re => list.findIndex(m => re.test(m.id));
  // Each rotary aircraft picked, pictured twice a moment apart: its blades turned between.
  for (const [name, n] of [['cobra', at(/^cobra/)], ['herk', at(/^c130/)]]) {
    if (n < 0) { console.log(`shelfNamesShots: no ${name} on the shelf`); continue; }
    await page.evaluate(k => window.__strike.pick(k), n);
    await page.waitForTimeout(900); await shot(`${name}-a`);
    await page.waitForTimeout(37); await shot(`${name}-b`);
  }
  // The HOG sent off ahead of the column's lead, then pictured as its stores come back.
  const hog = at(/^hog/);
  await page.evaluate(k => window.__strike.pick(k), hog);
  await page.waitForTimeout(500);
  const line = await page.evaluate(() => { window.__strike.lookAtLead(); return window.__strike.aheadOfLead(); });
  if (line) {
    await page.mouse.move(line.a.x, line.a.y); await page.mouse.down(); await page.mouse.move(line.b.x, line.b.y, { steps: 5 }); await page.mouse.up();
    await page.keyboard.press('BracketRight');
    await page.waitForFunction(n => window.__shelf.moments()[n].flight === 'back', hog, { timeout: 240000, polling: 16 });
    // (Each share of its stores back: a third, two thirds, all.)
    for (const share of [1 / 3, 2 / 3, 1]) {
      await page.waitForFunction(([n, s]) => { const m = window.__shelf.moments()[n]; return m.stores > 0 && m.storesShown >= Math.ceil(s * m.stores); }, [hog, share], { timeout: 240000, polling: 16 }).catch(() => undefined);
      await page.keyboard.press('BracketLeft'); await page.waitForTimeout(400);
      await shot(`hog-reload-${Math.round(share * 3)}of3`);
      await page.keyboard.press('BracketRight');
    }
  } else console.log('shelfNamesShots: no column to strike');
} finally {
  await browser.close();
}
