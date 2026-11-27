// The time to the first playable frame of a one-file build opened from disk, as the owner opens it (the lead: "the
// time to first playable frame measured on the owner's machine from disk"): headless Chrome on the GPU, as
// tools/smoke.mjs; the seconds to the page's load, to its first picture of the world (window.__look.firstPicture, if
// the page reports it), the browser's first paint (the loading screen), and to the game's first frame (window.__strike.frames() > 0), each run on a fresh browser.
//
//   node tools/look/firstFrame.mjs <file.html> [runs] [mission]
// (The page opened on a mission, Geisa's first by default: opened bare it shows the chapter screen and never plays.)
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file = 'dist/strikedefendergame-look.html', runs = '2', mission = 'geisa-1'] = process.argv.slice(2);
const url = `${pathToFileURL(resolve(file)).href}?mission=${encodeURIComponent(mission)}`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const times = [];
for (let k = 0; k < Number(runs); k++) {
  const browser = await chromium.launch({
    headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
    args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 300000 });
    const load = (Date.now() - t0) / 1000;
    let picture = null;
    const seen = page.waitForFunction(() => window.__look?.firstPicture, null, { timeout: 300000, polling: 50 }).then(() => { picture = (Date.now() - t0) / 1000; }).catch(() => {});
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 0, null, { timeout: 300000, polling: 50 });
    const playable = (Date.now() - t0) / 1000;
    await Promise.race([seen, new Promise(r => setTimeout(r, 10))]);
    // The page's own times from its start, ms: its first picture, and each stage of the look's scene.
    const own = await page.evaluate(() => ({ firstPaint: Math.round(performance.getEntriesByName('first-paint')[0]?.startTime ?? -1), firstPicture: window.__look?.firstPicture ?? null, stages: window.__look?.stages ?? null }));
    times.push({ load, picture, playable, ...own });
  } finally {
    await browser.close();
  }
}
console.log(JSON.stringify({ file, mb: +(statSync(file).size / 1e6).toFixed(1), runs: times }));
