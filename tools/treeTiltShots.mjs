/**
 * The same wood from one place at several tilts (in the strike video game; the owner, 2026-12-21: "trees ... change
 * orientation as the camera changes inclination"): the look's one file (tools/lookGame.mjs) on a mission, paused, the
 * camera held over one point at one distance and tilted through `TILTS`, a shot at each, with the frame's figures
 * (draw calls, GPU and CPU ms) over a short run of frames at each tilt. Headless on the GPU, uncapped.
 *
 *   node tools/treeTiltShots.mjs <look file> <out folder> [label, shot] [query, rung=0] [mission, geisa-hold] [WxH, 1600x900]
 *
 * `TILT_HOLD="e,n,h"` holds the camera itself at east e, north n (m), h m over the ground under its target, looking
 * north, and tilts it there; else `TILT_AT="e,n"` (the camera's target, m) and `TILT_DIST` (m) orbit the target, by
 * default the play camera's own at a third of its distance.
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const [file, out, label = 'shot', query = 'rung=0', mission = 'geisa-hold', size = '1600x900'] = process.argv.slice(2);
if (!file || !out) throw new Error('treeTiltShots: node tools/treeTiltShots.mjs <look file> <out folder> [label] [query] [mission] [WxH]');
mkdirSync(out, { recursive: true });
const [W, H] = size.split('x').map(Number);
/** The camera's tilts, radians above the level. */
const TILTS = (process.env.TILTS ?? '1.35,1.15,0.95,0.75').split(',').map(Number);
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG, ...UNCAPPED_FLAGS]);
const report = { label, query, mission, size, shots: [], errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  await page.goto(lookFileUrl(file, `${query}&mission=${mission}`), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 300000 });
  if (!(await page.evaluate(() => window.__strike.isPaused?.() ?? false))) await page.keyboard.press('KeyP');
  const start = await page.evaluate(() => window.__strike.cameraNow());
  const at = process.env.TILT_AT ? (([x, y]) => ({ ...start.at, x, y }))(process.env.TILT_AT.split(',').map(Number)) : start.at;
  const dist = Number(process.env.TILT_DIST) || start.dist / 3;
  report.camera = { start, at, dist };
  report.standIns = await page.evaluate(() => window.__strike.standInsUpright?.());
  await page.mouse.move(W - 4, 4);
  for (const el of TILTS) {
    const hold = process.env.TILT_HOLD?.split(',').map(Number);
    // (Held: the camera's place fixed, its target ahead of it where the tilt's line meets the ground.)
    const view = hold ? { ...start, az: 0, el, at: { ...start.at, x: hold[0], y: hold[1] + hold[2] / Math.tan(el) }, dist: hold[2] / Math.sin(el) } : { ...start, at, el, dist };
    await page.evaluate(c => window.__strike.lookFrom(c), view);
    await page.waitForTimeout(1500);
    // The frame's figures over 60 frames at this tilt.
    const stats = await page.evaluate(async () => {
      const rows = [];
      for (let k = 0; k < 60; k++) { await new Promise(r => requestAnimationFrame(r)); const s = window.__strike.frameStats?.(); if (s) rows.push(s); }
      const of = key => rows.map(r => r[key]).filter(v => typeof v === 'number').sort((a, b) => a - b);
      const p = (a, q) => a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : null;
      return { draws: p(of('draws'), 0.5), gpuMs50: p(of('gpuMs'), 0.5), gpuMsMax: p(of('gpuMs'), 1), cpuMs50: p(of('cpuMs'), 0.5), cpuMsMax: p(of('cpuMs'), 1) };
    });
    const name = `${label}-el${Math.round((el * 180) / Math.PI)}`;
    const png = join(out, `${name}.png`);
    await page.screenshot({ path: png });
    await sharp(png).webp({ quality: 86 }).toFile(join(out, `${name}.webp`));
    report.shots.push({ name, el, ...stats });
  }
} catch (e) { report.errors.push(String(e)); code = 1; }
await browser.close();
writeFileSync(join(out, `${label}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
process.exit(code);
