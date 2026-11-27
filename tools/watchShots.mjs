// MOCK (mock/watch only; a video game's HUD): the stopwatch's three placements pictured in the battle (geisa-1),
// headless on the GPU: per placement a still of the whole view at 1280x720 (the glance test), a close one of the
// corner, and the corner's frames through a camera turn, a pause by the crown, a resume and a speed-up by its pusher.
//   node tools/watchShots.mjs <out folder> [a,b,c]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], modes = (process.argv[3] ?? 'a,b,c').split(',');
if (!out) throw new Error('watchShots: node tools/watchShots.mjs <out folder> [a,b,c]');
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5397, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/look/game.html`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
try {
  for (const mode of modes) {
    const dir = join(out, `watch-${mode}-frames`);
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', e => console.error(`watchShots: page error: ${e}`));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`watchShots: ${m.text()}`); });
    await page.goto(`${base}?mission=geisa-1&watch=${mode}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && window.__watch, null, { timeout: 180000 });
    await page.waitForTimeout(5000);
    await page.screenshot({ path: join(out, `watch-${mode}-1280.png`) });
    const clip = mode === 'c' ? { x: 1280 - 340, y: 0, width: 340, height: 300 } : { x: 1280 - 300, y: 0, width: 300, height: mode === 'b' ? 450 : 320 };
    await page.screenshot({ path: join(out, `watch-${mode}-corner.png`), clip });
    // The motion: a camera turn (right drag), then the crown (pause), then the crown and the faster pusher.
    let k = 0;
    const grab = async n => { for (let i = 0; i < n; i++) { await page.screenshot({ path: join(dir, `f-${String(++k).padStart(3, '0')}.png`), clip }); await page.waitForTimeout(60); } };
    await grab(6);
    await page.mouse.move(500, 400); await page.mouse.down({ button: 'right' });
    for (let i = 0; i < 10; i++) { await page.mouse.move(500 + i * 40, 400); await grab(1); }
    await page.mouse.up({ button: 'right' });
    await grab(14);
    await page.evaluate(() => window.__watch.press('crown'));
    await grab(14);
    await page.evaluate(() => window.__watch.press('crown'));
    await grab(4);
    await page.evaluate(() => window.__watch.press('faster'));
    await grab(14);
    console.log(`watchShots: ${mode}: ${k} frames`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
