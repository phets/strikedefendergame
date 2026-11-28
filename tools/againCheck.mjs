// The battle after "again" (a video game; the owner's report of 2026-11-28 on his laptop: after the result's "again"
// the battle came back with a white sky, black-and-white streaks on the left, speckled woods and no haze): the look's
// page served by vite (closed at the end), headless on the GPU, a save with Lübeck's first mission open; Lübeck 1 played
// from a fresh load, its first settled frame pictured from a fixed camera, then played to its result at the top speed
// and "again" pressed AGAINS times, each battle's first settled frame pictured from the same camera and compared with
// the fresh one (the quality rung each was drawn at printed: a battle the automatic ladder stepped down is not a fault): a mean difference over FRAME_DIFF of 255 (the sky band's, or the whole picture's) fails. Every WebGPU
// error the page's device raises and its loss fail too. The time from the press of "again" to the battle's first frame
// (the table's pull-out, its wait and its dive) is printed with the device's live texture and buffer bytes.
//
// `G` presses of the quality key in the first battle put it on another rung than the table's (the laptop: its table on
// rung 4, the adapter's, its battle stepped by the ladder to another), the rung kept for every "again".
//
// AGAIN_ROUTE=pause: each again by the owner's steps of 2026-11-28 (a strike flown, then the pause menu's "again").
//
//   node tools/againCheck.mjs <out folder> [query, rung=4] [agains, 3] [G, 0] [mission, luebeck-1]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createServer } from 'vite';

/** The largest mean difference allowed between a battle after "again" and the fresh one, of 255 per channel (the same
 * battle again differs by 0.1 to 0.2, its smoke; drawn at the table's size instead of its rung's, by 1.9). */
const FRAME_DIFF = 1;
/** The sky's band at 1280 x 720 once the camera is tilted to the horizon, px. */
const SKY = { left: 0, top: 0, width: 1280, height: 140 };
const out = process.argv[2], query = process.argv[3] ?? 'rung=4', agains = Number(process.argv[4] ?? 3), presses = Number(process.argv[5] ?? 0), mission = process.argv[6] ?? 'luebeck-1';
if (!out) throw new Error('againCheck: node tools/againCheck.mjs <out folder> [query] [agains]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4', 'luebeck-1', 'luebeck-2'].map(id => [id, won])) };
const fails = [];
/** The mean difference of two pictures, of 255 per channel. */
async function differenceOf(a, b, region) {
  const [x, y] = await Promise.all([a, b].map(f => (region ? sharp(f).extract(region) : sharp(f)).removeAlpha().raw().toBuffer()));
  let sum = 0;
  for (let k = 0; k < x.length; k++) sum += Math.abs(x[k] - y[k]);
  return sum / x.length;
}
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => fails.push(`page error: ${e}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`againCheck: console: ${m.text().slice(0, 400)}`); });
  // The device's errors and loss, and its live bytes (textures and buffers made less those destroyed).
  await page.addInitScript(() => {
    const g = globalThis, A = g.GPUAdapter?.prototype, D = g.GPUDevice?.prototype;
    if (!A || !D) return;
    g.__gpu = { errors: [], lost: null, bytes: 0, peak: 0 };
    const live = new WeakMap(), add = (o, n) => { live.set(o, n); g.__gpu.bytes += n; g.__gpu.peak = Math.max(g.__gpu.peak, g.__gpu.bytes); };
    const ask = A.requestDevice;
    A.requestDevice = async function (...a) {
      const d = await ask.apply(this, a);
      d.addEventListener('uncapturederror', e => g.__gpu.errors.push(String(e.error?.message ?? e.error).slice(0, 400)));
      d.lost.then(i => { g.__gpu.lost = `${i.reason}: ${i.message}`; });
      return d;
    };
    const texBytes = { r8unorm: 1, rg8unorm: 2, r16float: 2, rgba8unorm: 4, 'rgba8unorm-srgb': 4, bgra8unorm: 4, rgba16float: 8, rg16float: 4, r32float: 4, rgba32float: 16, depth24plus: 4, 'depth24plus-stencil8': 4, depth32float: 4, depth16unorm: 2 };
    const mt = D.createTexture, mb = D.createBuffer;
    D.createTexture = function (desc) {
      const t = mt.call(this, desc), s = desc.size, w = s.width ?? s[0], h = s.height ?? s[1] ?? 1, l = s.depthOrArrayLayers ?? s[2] ?? 1;
      add(t, Math.round(w * h * l * (texBytes[desc.format] ?? 1) * (desc.mipLevelCount > 1 ? 1.333 : 1) * (desc.sampleCount ?? 1)));
      const kill = t.destroy; t.destroy = function () { g.__gpu.bytes -= live.get(t) ?? 0; live.set(t, 0); return kill.call(this); };
      return t;
    };
    D.createBuffer = function (desc) {
      const b = mb.call(this, desc); add(b, desc.size);
      const kill = b.destroy; b.destroy = function () { g.__gpu.bytes -= live.get(b) ?? 0; live.set(b, 0); return kill.call(this); };
      return b;
    };
  });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  const mb = () => page.evaluate(() => ({ mb: Math.round((globalThis.__gpu?.bytes ?? 0) / 1e6), peakMb: Math.round((globalThis.__gpu?.peak ?? 0) / 1e6), rung: window.__look?.rung ?? null }));
  /** The battle running: its camera tilted to the horizon, held paused, pictured as `name`. */
  const settle = async name => {
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    await page.waitForTimeout(2500);
    await page.keyboard.press('Space');
    await page.mouse.move(640, 600); await page.mouse.down({ button: 'right' }); await page.mouse.move(640, 100, { steps: 20 }); await page.mouse.up({ button: 'right' });
    for (let k = 0; k < 6; k++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(80); }
    await page.waitForTimeout(2500);
    const file = join(out, `${name}.png`);
    await page.screenshot({ path: file });
    await page.keyboard.press('Space');
    return file;
  };
  /** The battle played to its result at the top speed. */
  const toResult = async () => {
    for (let k = 0; k < 4; k++) await page.keyboard.press(']');
    await page.waitForSelector('[data-smoke="result"]', { timeout: 400000 });
    await page.waitForTimeout(1500);
  };
  await page.evaluate(m => window.__table.pick(m), mission);
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
  await page.evaluate(m => window.__table.start(m), mission);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  for (let k = 0; k < presses; k++) { await page.keyboard.press('g'); await page.waitForTimeout(300); }
  const fresh = await settle('fresh');
  console.log(`againCheck: fresh battle ${JSON.stringify(await mb())}`);
  /** The owner's route (AGAIN_ROUTE=pause): the A-10 strikes the column's lead and its pass is let land, then the
   * pause menu's "again" is held (its cap acts on a hold). */
  const pauseRestart = async k => {
    // (The column on the map first (a strike needs its lead in), the A-10 sent at it and seen in the air: the restart
    // while it flies, its trail still kept.)
    for (let k = 0; k < 2; k++) await page.keyboard.press(']');
    await page.waitForFunction(() => window.__strike.strikeLead('hog'), null, { timeout: 120000, polling: 500 });
    await page.waitForFunction(() => window.__strike.lookAtPlane(900), null, { timeout: 60000, polling: 250 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: join(out, `strike-${k}.png`) });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pause .again', { state: 'visible', timeout: 10000 });
    const box = await page.locator('.pause .again').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
  };
  for (let k = 1; k <= agains; k++) {
    if (process.env.AGAIN_ROUTE !== 'pause') await toResult();
    const t0 = Date.now();
    await page.evaluate(() => { globalThis.__oldStrike = window.__strike; });
    if (process.env.AGAIN_ROUTE === 'pause') await pauseRestart(k);
    else await page.click('[data-smoke="result"] [data-do="again"]');
    await page.waitForFunction(() => window.__strike && window.__strike !== globalThis.__oldStrike && window.__strike.frames() > 0, null, { timeout: 300000, polling: 100 });
    const toBattle = Date.now() - t0;
    const file = await settle(`again-${k}`);
    const sky = await differenceOf(fresh, file, SKY), whole = await differenceOf(fresh, file);
    console.log(`againCheck: again ${k}: ${(toBattle / 1000).toFixed(1)} s from the press to the battle; the sky differs from the fresh battle's by ${sky.toFixed(2)} of 255, the whole picture by ${whole.toFixed(2)}; ${JSON.stringify(await mb())}`);
    if (sky > FRAME_DIFF || whole > FRAME_DIFF) fails.push(`again ${k}: the battle is not as the fresh one (sky ${sky.toFixed(2)}, whole ${whole.toFixed(2)} of 255)`);
  }
  const gpu = await page.evaluate(() => globalThis.__gpu);
  if (gpu?.errors.length) fails.push(`${gpu.errors.length} WebGPU errors, the first: ${gpu.errors[0]}`);
  if (gpu?.lost) fails.push(`the device was lost: ${gpu.lost}`);
} finally {
  await browser.close();
  await server.close();
}
for (const f of fails) console.error(`againCheck: ${f}`);
process.exit(fails.length ? 1 : 0);
