/**
 * A column taking a road bend, frame by frame (in the strike video game; src/game/drawnHeading.ts, the owner's
 * mission-1 review of 2026-12-15: the tanks snapped to each new leg's heading at a bend). The built game
 * (dist/strikedefendergame-look.html: `node tools/lookGame.mjs`) on a mission, headless on the GPU: run until a vehicle
 * on its road nears a corner (window.__strike.bendAhead), the camera put close over the corner, then the page's frame
 * loop held and stepped a 60th of a second at a time (its clock too, so the battle runs exactly 60 frames a game
 * second, however slow the shots), a crop round that vehicle taken every `--every` frames, laid out as one sheet.
 *
 *   node tools/turnShots.mjs <out.png> [--file dist/strikedefendergame-look.html] [--mission geisa-hold]
 *                            [--frames 12] [--every 10] [--start 13] [--dist 70] [--deg 50] [--after 0] [--el 1.1]
 *                            [--label <text>]
 *
 * `--after`: the first corner found from that game time, s; `--el`: the camera's tilt, rad (1.57 straight down).
 * Run it through the heavy queue. `--start`: how far before the corner, m, the first vehicle is at the first frame.
 * Keep it close (geisa-hold's wide frames may show the enemy's reserve park).
 *
 * @module
 */
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const arg = (name, otherwise) => { const k = process.argv.indexOf(`--${name}`); return k > 0 ? process.argv[k + 1] : otherwise; };
const OUT = process.argv[2], FILE = arg('file', 'dist/strikedefendergame-look.html'), MISSION = arg('mission', 'geisa-hold');
const FRAMES = Number(arg('frames', 12)), EVERY = Number(arg('every', 10)), START = Number(arg('start', 13)), DIST = Number(arg('dist', 70)), DEG = Number(arg('deg', 50));
const AFTER = Number(arg('after', 0)), EL = Number(arg('el', 1.1));
const LABEL = arg('label', FILE), W = 1280, H = 720, CROP = { w: 360, h: 240 };
if (!OUT || !existsSync(FILE)) throw new Error('turnShots: node tools/turnShots.mjs <out.png> [--file <built game>] (build it first: node tools/lookGame.mjs)');

const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  // (The page's frame callbacks held while `__gate` is set and run one frame a `__step()`, the page's clock moved on a
  // 60th of a second each, so the battle's time is the frames' and not the shots'.)
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window), now = performance.now.bind(performance), held = [];
    let virtual = null;
    window.__gate = false;
    performance.now = () => virtual ?? now();
    window.requestAnimationFrame = cb => (window.__gate ? (held.push(cb), -1) : raf(cb));
    window.__hold = () => { virtual = now(); window.__gate = true; };
    window.__step = () => { virtual += 1000 / 60; const run = held.splice(0); for (const cb of run) cb(virtual); return run.length; };
  });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(lookFileUrl(FILE, `mission=${MISSION}`), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  // A vehicle within 120 m of a corner of DEG° or more (run on at x4 till one is).
  await page.evaluate(() => window.__strike.setSpeed(4));
  const bend = await page.waitForFunction(({ deg, after }) => { const b = window.__strike.bendAhead(deg, 120); return b && b.ahead > 40 && window.__strike.time() >= after ? b : null; }, { deg: DEG, after: AFTER }, { timeout: 300000, polling: 50 }).then(h => h.jsonValue());
  await page.evaluate(() => { window.__strike.setSpeed(1); window.__hold(); });
  await page.evaluate(({ b, dist, el }) => { const s = window.__strike, c = s.cameraNow(); s.lookFrom({ ...c, at: { x: b.x, y: b.y }, dist, el }); }, { b: bend, dist: DIST, el: EL });
  // (Stepped till that vehicle is START m from the corner; each frame's crop then round the vehicle, so it is seen turning.)
  const near = () => page.evaluate(b => { const v = window.__strike.vehicleNow(b.id); return v && { ...v, d: Math.hypot(v.x - b.x, v.y - b.y) }; }, bend);
  for (let k = 0; k < 6000; k++) {
    const v = await near();
    if (!v || v.d <= START) break;
    await page.evaluate(() => window.__step());
  }
  const cells = [];
  for (let f = 0; f < FRAMES; f++) {
    if (f) for (let k = 0; k < EVERY; k++) await page.evaluate(() => window.__step());
    const v = await near(), at = (v && await page.evaluate(q => window.__strike.screenOf(q.x, q.y), v)) ?? { x: W / 2, y: H / 2 };
    const left = Math.round(Math.max(0, Math.min(W - CROP.w, at.x - CROP.w / 2))), top = Math.round(Math.max(0, Math.min(H - CROP.h, at.y - CROP.h / 2)));
    const png = await page.screenshot();
    const t = await page.evaluate(() => window.__strike.time());
    const cell = await sharp(png).extract({ left, top, width: CROP.w, height: CROP.h }).composite([{ input: Buffer.from(`<svg width="${CROP.w}" height="24"><rect width="${CROP.w}" height="24" fill="black" opacity="0.55"/><text x="6" y="17" font-family="Arial" font-size="15" fill="white">${(f * EVERY / 60).toFixed(2)} s (game ${t.toFixed(2)} s)${v ? `, ${v.d.toFixed(1)} m from the corner` : ''}</text></svg>`), top: 0, left: 0 }]).png().toBuffer();
    cells.push(cell);
  }
  const COLS = 4, rows = Math.ceil(FRAMES / COLS), HEAD = 34;
  await sharp({ create: { width: COLS * CROP.w, height: rows * CROP.h + HEAD, channels: 3, background: '#202020' } })
    .composite([{ input: Buffer.from(`<svg width="${COLS * CROP.w}" height="${HEAD}"><text x="10" y="24" font-family="Arial" font-size="20" fill="white">${LABEL}: ${MISSION}, a ${bend.turn.toFixed(0)}° corner, ${FRAMES} frames ${EVERY} apart at 60 fps</text></svg>`), top: 0, left: 0 },
      ...cells.map((input, k) => ({ input, left: (k % COLS) * CROP.w, top: HEAD + Math.floor(k / COLS) * CROP.h }))])
    .png().toFile(OUT);
  console.log(`turnShots: ${OUT} (${bend.id}, corner ${bend.turn.toFixed(0)}° at ${bend.x.toFixed(0)}, ${bend.y.toFixed(0)})`);
} finally { await browser.close(); }
if (errors.length) { console.error(errors.slice(0, 3).join('\n')); process.exit(1); }
