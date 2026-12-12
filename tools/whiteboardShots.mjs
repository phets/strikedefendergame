/**
 * The panels as a whiteboard (in the strike video game; the owner's design of 2026-12-12, a draft behind
 * `?panels=whiteboard`, src/ui/board): geisa-south played with the flag, headless on the GPU, and shot:
 *
 * - `board-in-strip.png`: the board sliding in over the map and the slide pushed on (Escape), in slow motion (a tenth
 *   of its speed), frames about 50 ms of play apart;
 * - `pause.png`, `pause-hover.png` (GO ON hovered: the blue hatching), `pause-drag.png` (the volume's tick mid-drag);
 * - `graphics.png` (G), `graphics-hover.png`, `graphics-drag.png` (the resolution's tick mid-drag);
 * - `result-won.png`, `result-lost.png` (staged by `window.__board.result`, the same call the mission's end makes).
 *
 * `measure` instead: the frame time with the pause panel up, on the board and on today's panel (the flag off), the
 * frames' intervals uncapped and the GPU's time (?gputime), each over 4 s.
 *
 *   node tools/whiteboardShots.mjs <out folder> [measure] [WxH, 1366x768]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, UNCAPPED_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], isMeasure = process.argv[3] === 'measure', [VW, VH] = ((isMeasure ? process.argv[4] : process.argv[3]) ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('whiteboardShots: node tools/whiteboardShots.mjs <out folder> [measure] [WxH]');
mkdirSync(out, { recursive: true });
const mission = 'geisa-south';
const { server, origin } = await startVite();
const browser = await launchBrowser(isMeasure ? [...AWAKE_FLAGS, ...UNCAPPED_FLAGS] : AWAKE_FLAGS);
const report = { shots: [], errors: [], measures: {} };
let code = 0;

/** A page on the mission, the board's flag on or off, once its battle runs with the HUD in. */
async function battlePage(flag, extra = '') {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(`console: ${m.text().slice(0, 300)}`); });
  await page.goto(`${origin}look/game.html?mission=${mission}${flag ? '&panels=whiteboard' : ''}${extra}`, { waitUntil: 'load', timeout: 180000 });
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

try {
  if (isMeasure) {
    // (Each page in turn, the board's first and today's after unless SDG_ORDER=today-first: the first page of a run is
    // the cold one.)
    for (const flag of process.env.SDG_ORDER === 'today-first' ? [false, true] : [true, false]) {
      const page = await battlePage(flag, '&gputime');
      const name = flag ? 'board' : 'today';
      report.measures[`${name}-closed`] = await framesOver(page, 4000);
      // (Each panel's first opening, its frames from just before the key: the board's first show builds its pipelines.)
      const opening = async key => { const f = framesOver(page, 1500); await page.waitForTimeout(150); await page.keyboard.press(key); return f; };
      report.measures[`${name}-pause-opening`] = await opening('Escape');
      report.measures[`${name}-pause`] = await framesOver(page, 4000);
      await page.keyboard.press('Escape'); await page.waitForTimeout(800);
      report.measures[`${name}-graphics-opening`] = await opening('KeyG');
      report.measures[`${name}-graphics`] = await framesOver(page, 4000);
      console.log(`whiteboardShots: ${name}`, JSON.stringify(Object.fromEntries(Object.entries(report.measures).filter(([k]) => k.startsWith(name)).map(([k, v]) => [k, v.frame]))));
      await page.close();
    }
  } else {
    const page = await battlePage(true);
    const shot = async name => { await page.screenshot({ path: join(out, `${name}.png`) }); report.shots.push(name); console.log(`whiteboardShots: ${name}`); };
    const live = () => page.waitForFunction(() => window.__board?.isLive(), null, { timeout: 20000, polling: 50 });
    const centre = id => page.evaluate(i => window.__board.centreOf(i), id);
    const pageOf = (u, v) => page.evaluate(([a, b]) => window.__board.pageOf(a, b), [u, v]);
    await shot('battle');
    // The board coming in: a strip of frames.
    // (In slow motion, a tenth of its speed: a headless screenshot takes longer than a frame.)
    await page.evaluate(() => window.__board.slow(0.1));
    await page.keyboard.press('Escape');
    const frames = [];
    for (let k = 0; k < 15; k++) { frames.push(await page.screenshot()); await page.waitForTimeout(300); }
    await page.evaluate(() => window.__board.slow(1));
    const tw = Math.round(VW / 3), th = Math.round(VH / 3), cols = 5, rows = Math.ceil(frames.length / cols);
    const tiles = await Promise.all(frames.map(f => sharp(f).resize(tw, th).toBuffer()));
    await sharp({ create: { width: cols * tw + (cols - 1) * 4, height: rows * th + (rows - 1) * 4, channels: 3, background: '#111' } })
      .composite(tiles.map((t, k) => ({ input: t, left: (k % cols) * (tw + 4), top: Math.floor(k / cols) * (th + 4) }))).png().toFile(join(out, 'board-in-strip.png'));
    report.shots.push('board-in-strip');
    await live(); await page.waitForTimeout(400);
    await shot('pause');
    const goOn = await centre('resume');
    await page.mouse.move(goOn.x, goOn.y, { steps: 5 }); await page.waitForTimeout(500);
    await shot('pause-hover');
    // The volume's tick dragged from its end to the middle of its line, held there.
    const a = await pageOf(0.6, 0.42), b = await pageOf(0.36, 0.42);
    await page.mouse.move(a.x, a.y, { steps: 3 }); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 12 }); await page.waitForTimeout(250);
    await shot('pause-drag');
    await page.mouse.up();
    await page.keyboard.press('Escape'); await page.waitForTimeout(1400);
    await page.keyboard.press('KeyG');
    await live(); await page.waitForTimeout(500);
    await shot('graphics');
    const traa = await centre('traa');
    // (Held past a few of the live numbers' redraws: the hatching must stay laid through them.)
    await page.mouse.move(traa.x, traa.y, { steps: 5 }); await page.waitForTimeout(900);
    await shot('graphics-hover');
    const ga = await pageOf(0.245, 0.315), gb = await pageOf(0.16, 0.315);
    await page.mouse.move(ga.x, ga.y, { steps: 3 }); await page.mouse.down();
    await page.mouse.move(gb.x, gb.y, { steps: 10 }); await page.waitForTimeout(300);
    await shot('graphics-drag');
    await page.mouse.up(); await page.waitForTimeout(600);
    await page.keyboard.press('KeyG'); await page.waitForTimeout(1400);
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
    await live(); await page.waitForTimeout(500);
    await shot('result-won');
    await page.evaluate(r => window.__board.result(r), result(false));
    await page.waitForTimeout(600);
    await shot('result-lost');
  }
} catch (e) { console.error(`whiteboardShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, isMeasure ? 'measure.json' : 'report.json'), JSON.stringify(report, null, 2));
  console.log(`whiteboardShots: errors ${report.errors.length}`, report.errors.slice(0, 4).join(' / '));
  await browser.close();
  await server.close();
}
process.exit(code);
