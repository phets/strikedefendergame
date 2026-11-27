// The HUD overlay kept alive (src/ui/retainedSvg.ts) checked against the same markup parsed afresh, every frame of a
// busy half minute on geisa-1, in each style (a video game): node tools/retainCheck.mjs [file]
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const file = process.argv[2] ?? 'dist/strikedefendergame-look.html';
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'] });
let code = 0;
try {
  for (const style of ['kit', 'glass', 'console']) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.goto(`${pathToFileURL(resolve(file)).href}?mission=geisa-1&style=${style}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
    await page.waitForFunction(() => window.__strike.onMap() >= 6, null, { timeout: 300000, polling: 500 });
    const r = await page.evaluate(async () => {
      window.__retainCheck = { frames: 0, differ: 0 };
      for (let k = 0; k < 30; k++) { if (k % 6 === 0) for (const t of ['hog', 'pig']) window.__strike.strikeLead(t); window.__strike.lookAtLead(); await new Promise(f => setTimeout(f, 1000)); }
      const c = window.__retainCheck; window.__retainCheck = undefined; return c;
    });
    await page.screenshot({ path: `dist/retain-${style}.png` });
    console.log(JSON.stringify({ style, ...r }));
    if (r.differ || !r.frames) code = 1;
    await page.close();
  }
} finally { await browser.close(); }
process.exit(code);
