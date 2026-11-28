// The battle's HUD arriving once the dive has landed, and leaving at the battle's end, pictured (a video game): the
// look's one-file build (dist/strikedefendergame-look.html, npm run check makes it) opened headless on the GPU at
// 1280 × 720 with a seeded save, the table's start pressed, the battle lost at the top speed. The page's own frames are
// recorded as the compositor draws them (the screencast, each with its time), and a frame every 50 ms is kept from just
// before the arrival (the root's `kit-arrive`) to the HUD settled, and from the battle's end (`kit-over`) to the HUD
// gone: <out>/arrive/, <out>/leave/, and a sheet of each, its time on every frame.
//   node tools/hudArrivalShots.mjs <out folder>
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const out = process.argv[2];
if (!out) throw new Error('hudArrivalShots: node tools/hudArrivalShots.mjs <out folder>');
const PAGE = resolve('dist/strikedefendergame-look.html');
if (!existsSync(PAGE)) throw new Error('hudArrivalShots: no dist/strikedefendergame-look.html (npm run check builds it)');
/** The frames kept: every STEP_MS, from BEFORE_MS before each moment to its span after. */
const STEP_MS = 50, BEFORE_MS = 100, SPANS = { arrive: 750, leave: 1300 };
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-1': { won: true, stars: [true, true, true], bestKills: 900 } } };
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu', '--allow-file-access-from-files', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.error(`hudArrivalShots: page error: ${String(e).slice(0, 200)}`));
  await page.addInitScript(s => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); }
    // The moments, in the wall clock's seconds (the screencast's frames carry the same clock).
    const w = window, moments = (w.__moments = {});
    new MutationObserver(() => {
      const c = document.documentElement.classList;
      if (c.contains('kit-arrive') && !moments.arrive) moments.arrive = Date.now() / 1000;
      if (c.contains('kit-over') && !moments.leave) moments.leave = Date.now() / 1000;
    // (On the document: its root element is not made yet when this runs.)
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ['class'] });
    addEventListener('strike:landed', () => { moments.landed ??= Date.now() / 1000; });
  }, SEEDED);
  await page.goto(`${pathToFileURL(PAGE).href}?rung=5`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  const cdp = await page.context().newCDPSession(page), frames = [];
  cdp.on('Page.screencastFrame', f => { frames.push({ t: f.metadata.timestamp, data: f.data }); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  await page.click('[data-smoke="start"]', { force: true });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__moments.arrive, null, { timeout: 240000 });
  await page.waitForTimeout(1500);
  // Lost at the top speed: the battle's end, the HUD leaving.
  for (let i = 0; i < 4; i++) await page.keyboard.press(']');
  await page.waitForFunction(() => !!window.__moments.leave, null, { timeout: 300000 });
  await page.waitForTimeout(SPANS.leave + 500);
  await cdp.send('Page.stopScreencast');
  const moments = await page.evaluate(() => window.__moments);
  console.log(`hudArrivalShots: ${frames.length} frames recorded; landed ${moments.landed ? 'told' : 'not told (the fallback)'}`);
  for (const [name, span] of Object.entries(SPANS)) {
    const at = moments[name];
    if (!at) { console.log(`hudArrivalShots: no ${name} moment`); continue; }
    mkdirSync(join(out, name), { recursive: true });
    const kept = [];
    for (let ms = -BEFORE_MS; ms <= span; ms += STEP_MS) {
      // The frame on screen at that moment: the last one drawn at or before it.
      const f = frames.filter(q => q.t <= at + ms / 1000).at(-1);
      if (!f) continue;
      const file = join(out, name, `${name}-${String(ms + BEFORE_MS).padStart(4, '0')}.jpg`);
      writeFileSync(file, Buffer.from(f.data, 'base64'));
      kept.push({ ms, file, age: Math.round((at + ms / 1000 - f.t) * 1000) });
    }
    writeFileSync(join(out, name, 'frames.json'), JSON.stringify(kept, null, 1));
    console.log(`hudArrivalShots: ${name}: ${kept.length} frames, every ${STEP_MS} ms from ${-BEFORE_MS} ms`);
  }
} finally {
  await browser.close();
}
