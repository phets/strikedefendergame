// The one-page round trip pictured (a video game): the table, a start pressed before the world is ready (the lamp),
// the dive and the cross-fade into the battle (the seam), the battle lost at the top speed, the result's "again", the
// table pulling out from the battle's last camera, and the dive back in. The look's page served by vite, headless on the
// GPU at a laptop rung (?rung=5 by default), frames taken as fast as the browser gives them and every frame's interval
// logged, so a seam or a stall shows.
//   node tools/roundTripShots.mjs <out folder> [rung]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], rung = process.argv[3] ?? '5';
if (!out) throw new Error('roundTripShots: node tools/roundTripShots.mjs <out folder> [rung]');
for (const d of ['lamp', 'seam', 'back']) mkdirSync(join(out, d), { recursive: true });
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-1': { won: true, stars: [true, true, true], bestKills: 900 } } };
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5401, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const log = [];
const note = s => { log.push(s); console.log(`roundTrip: ${s}`); };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => note(`page error: ${String(e).slice(0, 200)}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) note(`console: ${m.text().slice(0, 200)}`); });
  page.on('framenavigated', f => { if (f === page.mainFrame() && log.length) note(`the page loaded again: ${f.url().slice(0, 120)}`); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, SEEDED);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?rung=${rung}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  // Every frame's interval from here, with a mark for each moment.
  await page.evaluate(() => { const w = window; w.__paces = []; let last = performance.now(); const tick = n => { w.__paces.push([Math.round(n), +(n - last).toFixed(1)]); last = n; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const mark = async name => { const t = await page.evaluate(() => Math.round(performance.now())); note(`${name} at ${t} ms`); return t; };
  // The lamp: sampled while the world builds; the start pressed early (the press kept, the lamp blinking).
  const t0 = await mark('table ready');
  const lamps = [];
  let k = 0;
  const shotLamp = async () => page.screenshot({ path: join(out, 'lamp', `l-${String(++k).padStart(3, '0')}.png`) });
  for (let i = 0; i < 6; i++) { lamps.push(await page.evaluate(() => `${window.__table.lamp}${document.body.dataset.world ? ' (world built)' : ''}`)); await shotLamp(); await page.waitForTimeout(250); }
  await page.click('[data-smoke="start"]', { force: true });
  await mark('start pressed');
  let seamAt = 0;
  for (let i = 0; i < 400 && !(await page.evaluate(() => !!window.__strike)); i++) {
    lamps.push(await page.evaluate(() => `${window.__table?.lamp}${document.body.dataset.world ? ' (world built)' : ''}`));
    if (i % 3 === 0) await shotLamp();
    if (!seamAt && (await page.evaluate(() => !!document.body.dataset.world))) seamAt = await mark('world built');
    await page.waitForTimeout(100);
  }
  note(`lamp states while waiting: ${[...new Set(lamps)].join(' -> ')}`);
  // The seam: the battle's first frames, the cross-fade from the table's last frame.
  await mark('battle exists');
  k = 0;
  for (let i = 0; i < 30; i++) await page.screenshot({ path: join(out, 'seam', `s-${String(++k).padStart(3, '0')}.png`) });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 120000 });
  await mark('battle running');
  // Lost at the top speed: the result.
  for (let i = 0; i < 4; i++) await page.keyboard.press(']');
  await page.waitForSelector('[data-smoke="result"]', { timeout: 300000 });
  await mark('result shown');
  await page.screenshot({ path: join(out, 'result.png') });
  // Again: the table pulling out from the battle's last camera, then the dive back in.
  await page.click('[data-smoke="result"] [data-do="again"]');
  await mark('again pressed');
  k = 0;
  for (let i = 0; i < 90 && !(await page.evaluate(() => (window.__strike?.frames() ?? 0) > 10)); i++) await page.screenshot({ path: join(out, 'back', `b-${String(++k).padStart(3, '0')}.png`) });
  await mark('battle running again');
  const paces = await page.evaluate(() => window.__paces);
  writeFileSync(join(out, 'paces.json'), JSON.stringify(paces));
  const slow = paces.filter(([, ms]) => ms > 50);
  note(`${paces.length} frames from the table on; over 33 ms: ${paces.filter(([, ms]) => ms > 33).length}; over 50 ms at: ${slow.map(([t, ms]) => `${t - t0}+${Math.round(ms)}`).join(', ') || 'none'}`);
} finally {
  writeFileSync(join(out, 'roundtrip-log.txt'), log.join('\n'));
  await browser.close();
  await server.close();
}
