/**
 * The ESC menu on the wall's screen (in the strike video game; the owner's plan of 2026-12-13, src/ui/board/escMenu.ts),
 * played headless on the GPU and shot. Modes:
 *
 * - `battle` (geisa-south, the desktop wrapper's quit hook stood in, src/game/desktop.ts, so QUIT GAME shows): `esc-battle.png` (the list),
 *   `options.png`, `hover-vs-chosen-1to1.png` (ON hovered while OFF is chosen, at 1:1), `graphics.png`, `controls.png`,
 *   `confirm-restart.png`, `confirm-exit.png`, `confirm-quit.png`, `confirm-reset.png`; `change-forward.png` and
 *   `change-back.png` (a slide change frozen every 0.04 s, its true time on each frame); `bare-light.png` and
 *   `bare-light-1to1.png` (the glass's dust on the bare light mid-change); `motes.png`, `motes-1to1.png` and
 *   `motes-1to1-levels.png` (the beam's motes, the last stretched so they can be found).
 * - `room` (the case room, `?table`): `esc-map.png`, `chapters.png`, then RESET PROGRESS confirmed: the page loaded
 *   again on the case with the progress new (checked, `room.json`).
 * - `traces`: OPTIONS in the case room with the strokes' traces and without (`?traces=off`), the same crop at 1:1 and
 *   at 3:1 (`traces-off-*.png`, `traces-on-*.png`).
 * - `measure` (geisa-south, uncapped, `?gputime`): the frames closed, at ESC's opening, with the list up (the glass's
 *   dust and the motes on), through slide changes, with GRAPHICS up, each over a few seconds.
 *
 *   node tools/escMenuShots.mjs <out folder> <battle|room|traces|measure> [WxH, 1366x768] [extra address, e.g. &traces=off]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, UNCAPPED_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const [out, mode = 'battle', size = '1366x768', extra = ''] = process.argv.slice(2), [VW, VH] = size.split('x').map(Number);
if (!out || !['battle', 'room', 'traces', 'measure'].includes(mode)) throw new Error('escMenuShots: node tools/escMenuShots.mjs <out folder> <battle|room|traces|measure> [WxH]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(mode === 'measure' ? [...AWAKE_FLAGS, ...UNCAPPED_FLAGS] : AWAKE_FLAGS);
const report = { shots: [], errors: [], measures: {}, checks: {} };
let code = 0;

/** The sheet's millimetres in the slide's u v (boardLayout.ts uOfMm, vOfMm). */
const uOf = x => 0.5 + (x - 148.5) * 0.0033154, vOf = y => 0.5 + (y - 105) * 0.0044209;

/** A new page, its errors noted; the desktop wrapper's quit hook stood in when `desktop`. */
async function newPage(desktop = false) {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(`console: ${m.text().slice(0, 300)}`); });
  if (desktop) await page.addInitScript(() => { window.__strikeQuit = () => { window.__quitAsked = true; }; });
  return page;
}

/** The battle on geisa-south, once it runs with the HUD in. */
async function battlePage(extra = '', desktop = false) {
  const page = await newPage(desktop);
  await page.goto(`${origin}look/game.html?mission=geisa-south${extra}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames?.() ?? 0) > 60, null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(3000);
  return page;
}

/** The case room on the table, open at once. */
async function roomPage(extra = '') {
  const page = await newPage(true);
  await seedSave(page, wonSave(['geisa-hold']));
  await page.goto(`${origin}look/game.html?table${extra}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table.view === 'table', null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(1500);
  return page;
}

const live = page => page.waitForFunction(() => window.__board?.isLive(), null, { timeout: 20000, polling: 30 });
/** Word `id` on the sheet up pressed, the pointer then put aside (the keys' choice underlined once the sheet lands). */
async function press(page, id, wait = true) {
  const c = await page.evaluate(i => window.__board.centreOf(i), id);
  if (!c) throw new Error(`escMenuShots: no word ${id} on the sheet`);
  await page.mouse.click(c.x, c.y);
  await page.mouse.move(VW - 4, VH - 4);
  if (wait) { await live(page); await page.waitForTimeout(400); }
}
const shot = async (page, name, clip) => { await page.screenshot({ path: join(out, `${name}.png`), ...(clip ? { clip } : {}) }); report.shots.push(name); console.log(`escMenuShots: ${name}`); };
/** The page's box round slide points (u0, v0) to (u1, v1), whole px, inside the view. */
async function boxOf(page, u0, v0, u1, v1) {
  const a = await page.evaluate(([u, v]) => window.__board.pageOf(u, v), [u0, v0]), b = await page.evaluate(([u, v]) => window.__board.pageOf(u, v), [u1, v1]);
  const x = Math.max(0, Math.floor(Math.min(a.x, b.x))), y = Math.max(0, Math.floor(Math.min(a.y, b.y)));
  return { x, y, width: Math.min(VW - x, Math.ceil(Math.abs(b.x - a.x))), height: Math.min(VH - y, Math.ceil(Math.abs(b.y - a.y))) };
}

/** A slide change from pressing `id`, frozen every 0.04 s of its time (slowed fifty times, held still for each frame):
 * a strip of the screen's light, each frame labelled with its true time. */
async function changeStrip(page, id, name) {
  const clip = await boxOf(page, -0.08, -0.08, 1.08, 1.08), frames = [];
  await page.evaluate(() => window.__board.slow(0.02));
  await press(page, id, false);
  for (const at of [0, 0.04, 0.08, 0.12, 0.16, 0.2, 0.24, 0.28, 0.32, 0.34]) {
    await page.waitForFunction(t => { const s = window.__board.changeS(); return s === null ? window.__board.isLive() : s >= t; }, at, { timeout: 20000, polling: 16 });
    const t = await page.evaluate(() => { window.__board.slow(0); return window.__board.changeS(); });
    await page.waitForTimeout(120);
    frames.push({ png: await page.screenshot({ clip }), t: t ?? 0.34 });
    await page.evaluate(() => window.__board.slow(0.02));
  }
  await page.evaluate(() => window.__board.slow(1));
  await live(page); await page.waitForTimeout(300);
  const tw = Math.round(clip.width / 2), th = Math.round(clip.height / 2), cols = 5, rows = Math.ceil(frames.length / cols);
  const tiles = await Promise.all(frames.map(async f => {
    const label = Buffer.from(`<svg width="${tw}" height="${th}"><rect x="4" y="4" width="70" height="22" fill="#000" opacity="0.6"/><text x="10" y="21" font-family="Consolas" font-size="16" fill="#f55">${f.t.toFixed(3)} s</text></svg>`);
    return sharp(f.png).resize(tw, th).composite([{ input: label }]).png().toBuffer();
  }));
  await sharp({ create: { width: cols * tw + (cols - 1) * 4, height: rows * th + (rows - 1) * 4, channels: 3, background: '#fff' } })
    .composite(tiles.map((t, k) => ({ input: t, left: (k % cols) * (tw + 4), top: Math.floor(k / cols) * (th + 4) }))).png().toFile(join(out, `${name}.png`));
  report.shots.push(name); console.log(`escMenuShots: ${name}`);
}

/** The frames' intervals and the GPU's times over `ms` (ms each): their mean, 95th percentile and worst. */
async function framesOver(page, ms) {
  return page.evaluate(async span => {
    const gaps = [], gpu = [];
    let last = performance.now();
    const until = last + span;
    await new Promise(done => {
      const step = now => {
        gaps.push(now - last); last = now;
        const g = window.__strike?.gpuMs?.(); if (typeof g === 'number') gpu.push(g);
        if (now < until) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
    const stat = a => { const s = [...a].sort((p, q) => p - q); return s.length ? { mean: +(s.reduce((p, q) => p + q, 0) / s.length).toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), worst: +s[s.length - 1].toFixed(2), n: s.length } : null; };
    // (The wall's marks painted ahead in the window, the longest first: src/ui/board/boardArt.ts warmSteps.)
    const warm = performance.getEntriesByName('board-warm').filter(e => e.startTime >= until - span && e.startTime <= until).map(e => [+e.duration.toFixed(1), e.detail]).sort((p, q) => q[0] - p[0]).slice(0, 4);
    // (And the slides painted in it, the longest first: whiteboard.ts paint, the live numbers' redraws among them.)
    const paints = performance.getEntriesByName('board-paint').filter(e => e.startTime >= until - span && e.startTime <= until).map(e => +e.duration.toFixed(1)).sort((p, q) => q - p);
    const worstAt = gaps.slice(2).reduce((w, g, k) => (g > w.g ? { g, k } : w), { g: 0, k: 0 });
    return { frame: stat(gaps.slice(2)), gpu: stat(gpu), warm, paints: { n: paints.length, longest: paints.slice(0, 4) }, worstFrameIndex: worstAt.k };
  }, ms);
}

try {
  if (mode === 'battle') {
    const page = await battlePage('', true);
    await page.keyboard.press('Escape');
    await live(page); await page.waitForTimeout(500);
    await shot(page, 'esc-battle');
    // (The confirmations from the list, each left with its safe choice.)
    for (const [id, name] of [['again', 'confirm-restart'], ['exit', 'confirm-exit'], ['quit', 'confirm-quit']]) { await press(page, id); await shot(page, name); await press(page, 'stay'); }
    await press(page, 'controls'); await shot(page, 'controls'); await press(page, 'back');
    // (A slide change forward, the list to OPTIONS, and back.)
    await changeStrip(page, 'options', 'change-forward');
    await shot(page, 'options');
    // (ON hovered while OFF is chosen, and the aim's ON chosen beside its OFF: the light pass and the full line, 1:1.)
    const on = await page.evaluate(() => window.__board.centreOf('mute-on'));
    await page.mouse.move(on.x, on.y, { steps: 4 }); await page.waitForTimeout(600);
    await shot(page, 'hover-vs-chosen-1to1', await boxOf(page, uOf(20), vOf(74), uOf(150), vOf(106)));
    await page.mouse.move(VW - 4, VH - 4);
    // (The beam's motes over the dark room under the screen, and the screen; stretched so the eye can find them.)
    await shot(page, 'motes');
    const under = await boxOf(page, 0.05, 0.85, 0.95, 1.3);
    await shot(page, 'motes-1to1', under);
    await sharp(join(out, 'motes-1to1.png')).normalise({ lower: 0, upper: 99.5 }).linear(3, 0).toFile(join(out, 'motes-1to1-levels.png'));
    report.shots.push('motes-1to1-levels');
    await press(page, 'graphics'); await shot(page, 'graphics'); await press(page, 'back');
    await press(page, 'reset'); await shot(page, 'confirm-reset'); await press(page, 'keep');
    // (The bare light mid-change: the glass's dust alone in the pool.)
    await page.evaluate(() => window.__board.slow(0.02));
    await press(page, 'graphics', false);
    await page.waitForFunction(() => (window.__board.changeS() ?? 0) >= 0.135, null, { timeout: 20000, polling: 16 });
    await page.evaluate(() => window.__board.slow(0));
    await page.waitForTimeout(200);
    await shot(page, 'bare-light');
    const mid = await page.evaluate(() => window.__board.pageOf(0.5, 0.5));
    await shot(page, 'bare-light-1to1', { x: Math.round(mid.x - 300), y: Math.round(mid.y - 200), width: 600, height: 400 });
    await sharp(join(out, 'bare-light-1to1.png')).normalise({ lower: 0.5, upper: 99.5 }).toFile(join(out, 'bare-light-1to1-levels.png'));
    report.shots.push('bare-light-1to1-levels');
    await page.evaluate(() => window.__board.slow(1));
    await live(page); await page.waitForTimeout(300);
    await changeStrip(page, 'back', 'change-back');
    // (Escape back to the list, and once more: the screen rolled up, the battle running again.)
    await page.keyboard.press('Escape'); await live(page); await page.waitForTimeout(300);
    await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
    report.checks.closed = await page.evaluate(() => ({ kind: window.__board.kind(), paused: window.__strike.isPaused() }));
    await page.close();
  } else if (mode === 'room') {
    const page = await roomPage();
    await page.keyboard.press('Escape');
    await live(page); await page.waitForTimeout(500);
    await shot(page, 'esc-map');
    await press(page, 'chapters'); await shot(page, 'chapters');
    await page.keyboard.press('Escape'); await live(page); await page.waitForTimeout(300);
    report.checks.backToList = await page.evaluate(() => !!window.__board.centreOf('chapters'));
    // RESET PROGRESS confirmed: the page loads again on the case, the progress new, the settings kept.
    await page.evaluate(() => localStorage.setItem('strikedefender.aimPrediction.v1', 'off'));
    await press(page, 'options'); await press(page, 'reset'); await press(page, 'confirm', false);
    await page.waitForFunction(() => window.__table?.ready && window.__table.view === 'table', null, { timeout: 240000, polling: 250 });
    report.checks.afterReset = await page.evaluate(() => ({ progress: JSON.parse(localStorage.getItem('strikedefender.progress.v1') ?? 'null'), aim: localStorage.getItem('strikedefender.aimPrediction.v1'), view: window.__table.view }));
    console.log('escMenuShots: after reset', JSON.stringify(report.checks.afterReset));
    await page.close();
  } else if (mode === 'traces') {
    for (const [name, extra] of [['traces-off', '&traces=off'], ['traces-on', '']]) {
      const page = await roomPage(extra);
      await page.keyboard.press('Escape'); await live(page); await page.waitForTimeout(400);
      await press(page, 'options');
      const clip = await boxOf(page, uOf(20), vOf(30), uOf(240), vOf(110));
      await shot(page, `${name}-1to1`, clip);
      // (The title and the rows under it, three times as large: the left half of the crop.)
      const part = { left: 0, top: 0, width: Math.min(clip.width, 330), height: clip.height };
      await sharp(join(out, `${name}-1to1.png`)).extract(part).resize(part.width * 3, part.height * 3, { kernel: 'nearest' }).toFile(join(out, `${name}-3to1.png`));
      report.shots.push(`${name}-3to1`);
      await page.close();
    }
  } else {
    const page = await battlePage(`&gputime${extra}`);
    report.measures.closed = await framesOver(page, 4000);
    const f = framesOver(page, 1500); await page.waitForTimeout(150); await page.keyboard.press('Escape');
    report.measures.escOpening = await f;
    await live(page); await page.waitForTimeout(300);
    report.measures.escUpDustOn = await framesOver(page, 4000);
    // (Slide changes one after another, the list to OPTIONS and back, through the measure.)
    const changes = framesOver(page, 4000);
    for (let k = 0; k < 8; k++) { await live(page); await press(page, k % 2 ? 'back' : 'options', false); await page.waitForTimeout(100); }
    report.measures.slideChanges = await changes;
    await live(page);
    await press(page, 'options'); await press(page, 'graphics');
    report.measures.graphicsUp = await framesOver(page, 4000);
    console.log('escMenuShots: measures', JSON.stringify(Object.fromEntries(Object.entries(report.measures).map(([k, v]) => [k, { ...v.frame, gpuMean: v.gpu?.mean ?? null, warm: v.warm, paints: v.paints }]))));
    await page.close();
  }
} catch (e) { console.error(`escMenuShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, `${mode}.json`), JSON.stringify(report, null, 2));
  console.log(`escMenuShots: errors ${report.errors.length}`, report.errors.slice(0, 4).join(' / '), JSON.stringify(report.checks));
  await browser.close();
  await server.close();
}
process.exit(code);
