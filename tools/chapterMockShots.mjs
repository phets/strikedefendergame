// The chapter screen's 3D mock-ups pictured (a video game): each concept of look/chapter-mock.html drawn headless on
// the GPU, its stills at 1280 x 720 (and 1920 x 1080 with `big`), and a short frame sequence of its motion. Serves the
// page itself (vite, closed at the end): no dev server is left running.
//
//   node tools/chapterMockShots.mjs <out folder> [concepts, e.g. abcd] [stills|seq|all|big] [one still's name]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], concepts = [...(process.argv[3] ?? 'abcd')], what = process.argv[4] ?? 'all', only = process.argv[5];
if (!out) throw new Error('chapterMockShots: node tools/chapterMockShots.mjs <out folder> [concepts] [stills|seq|all|big]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5391, strictPort: false, host: '127.0.0.1' } });
await server.listen();
const port = server.httpServer.address().port;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
/** How many frames the motion's sequence has. */
const SEQ = 8;
try {
  for (const c of concepts) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', e => console.error(`chapterMockShots ${c}: page error: ${e}`));
    page.on('console', m => { if (m.type() === 'error') console.error(`chapterMockShots ${c}: ${m.text()}`); });
    await page.goto(`http://127.0.0.1:${port}/look/chapter-mock.html?c=${c}&hold=1`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__mock?.ready, null, { timeout: 240000 });
    const state = await page.evaluate(() => ({ error: window.__mock.error, loop: window.__mock.loop, stills: window.__mock.stills }));
    if (state.error) { console.error(`chapterMockShots ${c}: ${state.error}`); await page.close(); continue; }
    const shoot = async (t, file) => {
      // (Twice: the first draw of a new view may still be compiling its materials.)
      for (let k = 0; k < 2; k++) await page.evaluate(time => window.__mock.frame(time), t);
      await page.waitForTimeout(120);
      await page.screenshot({ path: join(out, file) });
      console.log(`chapterMockShots: ${file}`);
    };
    if (what !== 'seq') {
      for (const [name, t] of Object.entries(state.stills)) if (!only || only === name) await shoot(t, `chapter3d-${c}-${name}-1280.png`);
      if (what === 'big') {
        await page.setViewportSize({ width: 1920, height: 1080 });
        await page.waitForTimeout(300);
        for (const [name, t] of Object.entries(state.stills)) await shoot(t, `chapter3d-${c}-${name}-1920.png`);
        await page.setViewportSize({ width: 1280, height: 720 });
      }
    }
    if (what === 'seq' || what === 'all' || what === 'big') {
      await page.setViewportSize({ width: 640, height: 360 });
      await page.waitForTimeout(300);
      for (let k = 0; k < SEQ; k++) await shoot((state.loop * k) / SEQ, `chapter3d-${c}-seq-${k + 1}.png`);
      // The frame time of the loop running, as this computer draws it (not the owner's laptop).
      const ms = await page.evaluate(async () => { const t0 = performance.now(); for (let k = 0; k < 60; k++) await window.__mock.frame((k / 60) * window.__mock.loop); return (performance.now() - t0) / 60; });
      console.log(`chapterMockShots ${c}: ${ms.toFixed(1)} ms a frame at 640 x 360 here`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
