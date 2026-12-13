/**
 * The panels on the wall's screen (in the strike video game; the owner's design of 2026-12-12, src/ui/board): geisa-south
 * played headless on the GPU, and shot:
 *
 * - `board-in-strip.png`: the board sliding in over the map and the slide pushed on (Escape), in slow motion (a tenth
 *   of its speed), frames about 50 ms of play apart;
 * - `pause.png`, `pause-hover.png` (the ESC list, RESUME hovered: its light underline), `pause-hover-on.png` (OPTIONS:
 *   ON hovered, OFF chosen),
 *   `pause-drag.png` (the volume's tick mid-drag);
 * - `graphics.png` (OPTIONS, GRAPHICS), `graphics-hover.png`, `graphics-drag.png` (the resolution's tick mid-drag);
 * - `result-won.png`, `result-lost.png` (staged by `window.__board.result`, the same call the mission's end makes);
 * - `case-strip.png`, `case-graphics.png`: the case room (the table, `?table`), Escape: the camera rising from the case
 *   to the screen on the wall behind it, and GRAPHICS there (OPTIONS, GRAPHICS).
 *
 * `measure` instead: the frame time with the panels closed, each one's first opening and with it up (the pause, the
 * graphics), the frames' intervals uncapped and the GPU's time (?gputime), each over 4 s.
 *
 *   node tools/whiteboardShots.mjs <out folder> [measure] [WxH, 1366x768]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, UNCAPPED_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], isMeasure = process.argv[3] === 'measure', [VW, VH] = ((isMeasure ? process.argv[4] : process.argv[3]) ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('whiteboardShots: node tools/whiteboardShots.mjs <out folder> [measure] [WxH]');
mkdirSync(out, { recursive: true });
const mission = 'geisa-south';
const { server, origin } = await startVite();
const browser = await launchBrowser(isMeasure ? [...AWAKE_FLAGS, ...UNCAPPED_FLAGS] : AWAKE_FLAGS);
const report = { shots: [], errors: [], measures: {} };
let code = 0;

/** A page on the mission, once its battle runs with the HUD in. */
async function battlePage(extra = '') {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(`console: ${m.text().slice(0, 300)}`); });
  await page.goto(`${origin}look/game.html?mission=${mission}${extra}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames?.() ?? 0) > 60, null, { timeout: 300000, polling: 250 });
  await page.waitForTimeout(3500);
  return page;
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
    return { frame: stat(gaps.slice(2)), gpu: stat(gpu) };
  }, ms);
}

/** Word `id` on the sheet up on `page` pressed, once it lies still, and the next sheet waited for. */
async function pressWord(page, id) {
  await page.waitForFunction(() => window.__board?.isLive(), null, { timeout: 20000, polling: 50 });
  const c = await page.evaluate(i => window.__board.centreOf(i), id);
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(100);
  await page.waitForFunction(() => window.__board?.isLive(), null, { timeout: 20000, polling: 50 });
  await page.waitForTimeout(300);
}

/** The camera rising to the wall's screen on `page` after `key`, in slow motion (a tenth of its speed: a headless
 * screenshot takes longer than a frame): a strip of frames, `name`. */
async function strip(page, key, name) {
  await page.waitForFunction(() => !!window.__board, null, { timeout: 30000 });
  await page.evaluate(() => window.__board.slow(0.1));
  await page.keyboard.press(key);
  const frames = [];
  for (let k = 0; k < 15; k++) { frames.push(await page.screenshot()); await page.waitForTimeout(450); }
  await page.evaluate(() => window.__board.slow(1));
  const tw = Math.round(VW / 3), th = Math.round(VH / 3), cols = 5, rows = Math.ceil(frames.length / cols);
  const tiles = await Promise.all(frames.map(f => sharp(f).resize(tw, th).toBuffer()));
  await sharp({ create: { width: cols * tw + (cols - 1) * 4, height: rows * th + (rows - 1) * 4, channels: 3, background: '#111' } })
    .composite(tiles.map((t, k) => ({ input: t, left: (k % cols) * (tw + 4), top: Math.floor(k / cols) * (th + 4) }))).png().toFile(join(out, `${name}.png`));
  report.shots.push(name);
}

try {
  if (isMeasure) {
    {
      const page = await battlePage('&gputime');
      const name = 'board';
      report.measures[`${name}-closed`] = await framesOver(page, 4000);
      // (Each panel's first opening, its frames from just before the key: the board's first show builds its pipelines.)
      const opening = async key => { const f = framesOver(page, 1500); await page.waitForTimeout(150); await page.keyboard.press(key); return f; };
      report.measures[`${name}-pause-opening`] = await opening('Escape');
      report.measures[`${name}-pause`] = await framesOver(page, 4000);
      await pressWord(page, 'options'); await pressWord(page, 'graphics');
      report.measures[`${name}-graphics`] = await framesOver(page, 4000);
      console.log(`whiteboardShots: ${name}`, JSON.stringify(Object.fromEntries(Object.entries(report.measures).filter(([k]) => k.startsWith(name)).map(([k, v]) => [k, v.frame]))));
      await page.close();
    }
  } else {
    const page = await battlePage();
    const shot = async name => { await page.screenshot({ path: join(out, `${name}.png`) }); report.shots.push(name); console.log(`whiteboardShots: ${name}`); };
    const live = () => page.waitForFunction(() => window.__board?.isLive(), null, { timeout: 20000, polling: 50 });
    const centre = id => page.evaluate(i => window.__board.centreOf(i), id);
    const pageOf = (u, v) => page.evaluate(([a, b]) => window.__board.pageOf(a, b), [u, v]);
    await shot('battle');
    // The board coming in: a strip of frames.
    await strip(page, 'Escape', 'board-in-strip');
    await live(); await page.waitForTimeout(400);
    await shot('pause');
    const goOn = await centre('resume');
    await page.mouse.move(goOn.x, goOn.y, { steps: 5 }); await page.waitForTimeout(500);
    await shot('pause-hover');
    await pressWord(page, 'options');
    // (ON hovered while OFF is chosen: the light pass and the full line side by side.)
    const on = await centre('mute-on');
    await page.mouse.move(on.x, on.y, { steps: 5 }); await page.waitForTimeout(500);
    await shot('pause-hover-on');
    // The volume's tick dragged from its end to the middle of its line, held there.
    // (The sheet's millimetres in the picture's u v: boardLayout.ts uOfMm, vOfMm; OPTIONS' volume line at 63.9 mm, 94.4
    // to 214.4.)
    const uOf = x => 0.5 + (x - 148.5) * 0.0033154, vOf = y => 0.5 + (y - 105) * 0.0044209;
    const a = await pageOf(uOf(200), vOf(63.9)), b = await pageOf(uOf(145), vOf(63.9));
    await page.mouse.move(a.x, a.y, { steps: 3 }); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 12 }); await page.waitForTimeout(250);
    await shot('pause-drag');
    await page.mouse.up();
    await page.mouse.move(VW - 4, VH - 4);
    await pressWord(page, 'graphics');
    await shot('graphics');
    const traa = await centre('traa');
    // (Held past a few of the live numbers' redraws: the underline must stay laid through them.)
    await page.mouse.move(traa.x, traa.y, { steps: 5 }); await page.waitForTimeout(900);
    await shot('graphics-hover');
    const ga = await pageOf(uOf(65), vOf(96)), gb = await pageOf(uOf(35), vOf(96));
    await page.mouse.move(ga.x, ga.y, { steps: 3 }); await page.mouse.down();
    await page.mouse.move(gb.x, gb.y, { steps: 10 }); await page.waitForTimeout(300);
    await shot('graphics-drag');
    // (The resolution dragged back past its line's end, to 1.00 as it was: left lowered, every later shot (the result's)
    // was drawn at that lower resolution, its small type a blur.)
    const gc = await pageOf(uOf(90), vOf(96));
    await page.mouse.move(gc.x, gc.y, { steps: 10 }); await page.waitForTimeout(200);
    await page.mouse.up(); await page.waitForTimeout(600);
    for (let k = 0; k < 3; k++) { await page.keyboard.press('Escape'); await page.waitForTimeout(600); }
    await page.waitForTimeout(1000);
    const result = won => ({
      chapter: 'geisa', n: 3, name: 'South Bridge', time: won ? 412 : 268, won, conditions: [], stars: [won, won, false], pay: won ? 350 : 60, currency: won ? 1450 : 1160, next: won ? 'geisa-town' : null,
      starViews: [
        { id: 'win', picto: 'hold', label: 'HOLD', target: 'TO END', now: '', state: won ? 'met' : 'failed' },
        { id: 'noLoss', picto: 'cond-aircraft', label: 'NO LOSS', target: '0 LOST', now: won ? '0' : '2', state: won ? 'met' : 'failed' },
        { id: 'aaQuick', picto: 'cond-airdefence', label: 'AA DOWN', target: '≤ 90 s', now: won ? '124 s' : '–', state: 'failed' },
      ],
    });
    await page.evaluate(r => window.__board.result(r), result(true));
    await page.mouse.move(VW - 5, VH / 2);
    // (After the reveal: its stars drawn in and its pay counted up, 1.5 s from the slide's arrival.)
    await live(); await page.waitForTimeout(2000);
    await shot('result-won');
    await page.evaluate(r => window.__board.result(r), result(false));
    await live(); await page.waitForTimeout(2000);
    await shot('result-lost');
    await page.close();
    // The case room: the table, G.
    const room = await browser.newPage({ viewport: { width: VW, height: VH } });
    room.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
    await seedSave(room, wonSave(['geisa-hold']));
    await room.goto(`${origin}look/game.html?table`, { waitUntil: 'load', timeout: 180000 });
    await room.waitForFunction(() => window.__table?.ready && window.__table.view === 'table', null, { timeout: 300000, polling: 250 });
    await room.waitForTimeout(1500);
    await room.screenshot({ path: join(out, 'case.png') }); report.shots.push('case');
    await strip(room, 'Escape', 'case-strip');
    await pressWord(room, 'options'); await pressWord(room, 'graphics');
    await room.waitForTimeout(600);
    await room.screenshot({ path: join(out, 'case-graphics.png') }); report.shots.push('case-graphics');
    console.log('whiteboardShots: case-graphics');
  }
} catch (e) { console.error(`whiteboardShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, isMeasure ? 'measure.json' : 'report.json'), JSON.stringify(report, null, 2));
  console.log(`whiteboardShots: errors ${report.errors.length}`, report.errors.slice(0, 4).join(' / '));
  await browser.close();
  await server.close();
}
process.exit(code);
