// The cross-fade from the sand table into the battle (a video game; the one-page seam), pictured on the battle's own
// page and frame loop: the view cross-faded from a frame of one colour (window.__strike.fadeFrom, as from the table's
// last frame), pictures at 0, 0.15, 0.3 and 0.45 s of a 0.4 s fade into <out>: node tools/fadeShots.mjs <out>. Fails
// unless the first picture shows the colour as filled, within FADE_TOLERANCE (default 12) a channel (the picture is taken a frame into the fade, at 0.95; encoded twice the fill read 255,99,99), at the frame's middle
// (the table's last frame shown as it was: encoded twice it came out washed out).
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2] ?? 'dist/fade';
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => { console.error('[page]', String(e)); code = 1; });
  await page.goto(`${server.resolvedUrls.local[0]}look/game.html?mission=geisa-1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 180000 });
  if (!(await page.evaluate(() => { window.__fadeAt = performance.now(); window.__look.fadeLog = []; return window.__strike.fadeFrom(0xff2020, 0.4); }))) throw new Error('the view has no cross-fade');
  for (const at of [0, 0.15, 0.3, 0.45]) {
    await page.waitForFunction(t => performance.now() - window.__fadeAt >= t * 1000, at, { polling: 'raf', timeout: 10000 });
    const shot = await page.screenshot({ path: join(out, `fade-${at.toFixed(2)}.png`) });
    if (at === 0) {
      const px = await page.evaluate(async b64 => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return [...g.getImageData(img.width >> 1, img.height >> 1, 1, 1).data.slice(0, 3)];
      }, shot.toString('base64'));
      const want = [0xff, 0x20, 0x20], most = Number(process.env.FADE_TOLERANCE ?? 12), off = Math.max(...px.map((v, k) => Math.abs(v - want[k])));
      console.log(`fadeShots: the first picture's middle ${px.join(',')}, the fill ${want.join(',')}`);
      if (off > most) { console.error(`fadeShots: the fade's first frame is off the table's picture by ${off} a channel`); code = 1; }
    }
    console.log(`fadeShots: ${at} s`);
  }
  console.log('fade strengths by frame', JSON.stringify(await page.evaluate(() => window.__look.fadeLog)));
} finally { await browser.close(); await server.close(); }
process.exit(code);
