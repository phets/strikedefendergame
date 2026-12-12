/**
 * The aim's shots (in the strike video game; the black aim, the default since round 5, `&aim=green` the green):
 * cameras far/mid/close/low over an open-field spot and the woods' spot A; bare, hover, gun and HOG shots, the cursor
 * while the LIGHT battery cools down (`-cool`), with 1:1 and 3x crops; the film's margin measured from aimed/bare
 * luminance along four screen ways; then an ordered LIGHT call's time ring over the field at every camera (`-pending`).
 * `LINES=1` adds the front's lines (the zones' outlines, the rear edge, the border) at every camera; `SPOTS` and
 * `UNITS` narrow the rest (`SPOTS=none UNITS=none LINES=1` for the lines only; `MISSION` the mission).
 *
 *   node tools/aimShots.mjs <out folder> [query, as `&aim=green`] [WxH, 1366x768]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, UNCAPPED_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? '', [VW, VH] = (process.argv[4] ?? '1366x768').split('x').map(Number), mission = process.env.MISSION ?? 'geisa-south';
if (!out) throw new Error('aimShots: node tools/aimShots.mjs <out folder> [query] [WxH]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ hmr: false });
const browser = await launchBrowser(process.env.UNCAPPED ? [...AWAKE_FLAGS, ...UNCAPPED_FLAGS] : AWAKE_FLAGS);
const report = { shots: [], errors: [], frames: null, hogFrames: null, margins: {}, pxPerM: {} };
/** The cameras: the owner's three zooms and a low angle (el, rad), and a closer low one (his picture 4) on request. */
const CAMS = [{ name: 'far', dist: 1400 }, { name: 'mid', dist: 650 }, { name: 'close', dist: 220 }, { name: 'low', dist: 420, el: 0.2 }, { name: 'lowclose', dist: 260, el: 0.25 }]
  .filter(c => (process.env.CAMS ?? 'far,mid,close,low').split(',').includes(c.name));
const SPOTS = (process.env.SPOTS ?? 'field,woods').split(','), UNITS = (process.env.UNITS ?? 'light,heavy,hog').split(',');
const WOODS = { cam: { x: 96.97, y: -3448.53 }, at: { x: 960, y: 540 } };
const HOG_HALF_M = 70;
/** The open field's spot: a screen point (px at 1366x768) in the far view over the lead column's town. */
const FIELD_PX = { x: 250, y: 600 };
/** The meadow's middle, a screen point in the far view over FIELD_PX's ground (clear of its woods at every zoom). */
const FIELD_MIDDLE_PX = { x: 612, y: 372 };
const frameGaps = () => new Promise(done => {
  const gaps = []; let last = performance.now();
  const tick = now => { gaps.push(now - last); last = now; if (gaps.length < 120) requestAnimationFrame(tick); else { gaps.shift(); done({ meanMs: gaps.reduce((x, y) => x + y, 0) / gaps.length, worstMs: Math.max(...gaps), stats: window.__strike.frameStats() }); } };
  requestAnimationFrame(tick);
});
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) report.errors.push(m.text().slice(0, 300)); });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?table${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__table.view === 'table', null, { timeout: 180000 });
  await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 300000, polling: 250 });
  await page.click(`[data-mission="${mission}"]`, { force: true });
  await page.waitForTimeout(1500);
  await page.click(`[data-start="${mission}"]`);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.evaluate(() => window.__strike.setSpeed(4));
  await page.waitForFunction(() => !!window.__strike.leadIn(0), null, { timeout: 420000, polling: 500 });
  await page.waitForFunction(() => window.__strike.leadIn(0) && window.__strike.time() > 50, null, { timeout: 420000, polling: 500 });
  await page.evaluate(() => { window.__strike.setSpeed(0); window.__strike.setMoney(1250); });
  const wait = ms => page.waitForTimeout(ms);
  const away = async () => { await page.mouse.move(VW - 4, 4, { steps: 4 }); };
  const groundUnder = at => page.evaluate(([sx, sy]) => {
    const c = window.__strike.cameraNow();
    let x = c.at.x, y = c.at.y;
    for (let k = 0; k < 30; k++) {
      const s = window.__strike.screenOf(x, y), sx1 = window.__strike.screenOf(x + 1, y), sy1 = window.__strike.screenOf(x, y + 1);
      if (!s || !sx1 || !sy1) break;
      const a = sx1.x - s.x, b = sy1.x - s.x, c2 = sx1.y - s.y, d = sy1.y - s.y, det = a * d - b * c2, ex = sx - s.x, ey = sy - s.y;
      if (Math.hypot(ex, ey) < 0.05 || Math.abs(det) < 1e-9) break;
      x += (d * ex - b * ey) / det; y += (a * ey - c2 * ex) / det;
    }
    return { x, y };
  }, [at.x, at.y]);
  await page.evaluate(() => { window.__strike.lookAtLead(); const c = window.__strike.cameraNow(); window.__strike.lookAtPoint(c.at.x, c.at.y, 650); });
  await wait(1500);
  const lane = await page.evaluate(() => window.__strike.aheadOfLead());
  const town = await groundUnder(lane ? { x: (lane.a.x + lane.b.x) / 2, y: (lane.a.y + lane.b.y) / 2 } : { x: VW / 2, y: VH / 2 });
  const playCam = await page.evaluate(() => window.__strike.cameraNow());
  // (The open field: the meadow ringed by woods south-west of the town, as the far camera over the town sees it.)
  await page.evaluate(([x, y, c]) => window.__strike.lookFrom({ at: { x, y }, az: c.az, el: c.el, dist: 1400 }), [town.x, town.y, playCam]);
  await wait(1500);
  const meadow = await groundUnder(FIELD_PX);
  await page.evaluate(([x, y, c]) => window.__strike.lookFrom({ at: { x, y }, az: c.az, el: c.el, dist: 1400 }), [meadow.x, meadow.y, playCam]);
  await wait(1200);
  const field = await groundUnder(FIELD_MIDDLE_PX);
  await page.evaluate(([x, y]) => window.__strike.lookAtPoint(x, y, 650), [WOODS.cam.x, WOODS.cam.y]);
  await wait(1200);
  const woods = await groundUnder(WOODS.at);
  report.spots = { town, field, woods, playCam };
  const shot = async (name, at) => {
    const png = await page.screenshot({ path: join(out, `${name}.png`) });
    const crop = (w, h) => ({ left: Math.round(Math.min(VW - w, Math.max(0, at.x - w / 2))), top: Math.round(Math.min(VH - h, Math.max(0, at.y - h / 2))), width: w, height: h });
    await sharp(png).extract(crop(520, 300)).toFile(join(out, `${name}-crop1x.png`));
    await sharp(png).extract(crop(232, 134)).resize(696, 402, { kernel: 'nearest' }).toFile(join(out, `${name}-crop3x.png`));
    report.shots.push(name); console.log(`aimShots: ${name}`);
    return sharp(png).removeAlpha().raw().toBuffer();
  };
  const measure = (bare, aimed, at) => {
    const lum = (buf, x, y) => { const k = (Math.round(y) * VW + Math.round(x)) * 3; return 0.2126 * buf[k] + 0.7152 * buf[k + 1] + 0.0722 * buf[k + 2]; };
    const ratio = (x, y) => lum(aimed, x, y) / Math.max(4, lum(bare, x, y));
    const got = {};
    for (const [way, [dx, dy]] of Object.entries({ right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] })) {
      let cut = null, ink = null;
      for (let r = 300; r >= 2; r--) {
        const x = at.x + dx * r, y = at.y + dy * r;
        if (x < 2 || y < 2 || x >= VW - 2 || y >= VH - 2) continue;
        const v = [0, 1, 2].map(j => ratio(x - dx * j, y - dy * j));
        if (cut === null && v.every(t => t < 0.965)) cut = r;
        if (cut !== null && ink === null && v.every(t => t < 0.45)) { ink = r; break; }
      }
      got[way] = { cutPx: cut, inkPx: ink, marginPx: cut !== null && ink !== null ? cut - ink : null };
    }
    return got;
  };
  // (The pen on the front's lines, `LINES=1`: the zones' outlines at the front's middle, the rear edge's middle and
  // the border nearest the front, at every camera: `lines-<kind>-<cam>`.)
  if (process.env.LINES) {
    const lines = await page.evaluate(() => { const q = window.__strike.front(), cue = q?.cues[0]; return { ...window.__strike.penLines(), front: q?.mid ?? null, cue: cue ? { x: (cue.from.x + cue.to.x) / 2, y: (cue.from.y + cue.to.y) / 2 } : null }; });
    report.lines = lines;
    if (lines.vehicle) await page.evaluate(() => { window.__strike.stageFleet(['light', 'heavy', 'hog']); window.__strike.pickType('light'); });
    for (const [kind, g] of Object.entries(lines).filter(([, g]) => g)) {
      for (const cam of CAMS) {
        await away();
        await page.evaluate(([x, y, dist, el, c]) => window.__strike.lookFrom({ at: { x, y }, az: c.az, el: el ?? c.el, dist }), [g.x, g.y, cam.dist, cam.el ?? null, playCam]);
        await wait(1500);
        const at = (await page.evaluate(([x, y]) => window.__strike.screenOf(x, y), [g.x, g.y])) ?? { x: VW / 2, y: VH / 2 };
        // (A vehicle's bullseye: the LIGHT picked, the pointer by it.)
        if (kind === 'vehicle') { await page.mouse.move(at.x + 30, at.y + 20, { steps: 4 }); await wait(900); }
        await shot(`lines-${kind}-${cam.name}`, at);
      }
    }
    await away();
  }
  await page.evaluate(() => window.__strike.stageFleet(['light', 'heavy', 'hog']));
  /** A gun's aim (`type` light or heavy) over `at`: before a press (hover) and pressed and held, then dropped. */
  const gunShots = async (type, base, bare, at) => {
    await away();
    await page.evaluate(t => window.__strike.pickType(t), type); await wait(400);
    await page.mouse.move(at.x, at.y, { steps: 6 }); await wait(1100);
    report.margins[`${base}-${type}-hover`] = measure(bare, await shot(`${base}-${type}-hover`, at), at);
    await page.mouse.down(); await page.mouse.move(at.x + 2, at.y + 1, { steps: 2 }); await wait(1100);
    report.margins[`${base}-${type}`] = measure(bare, await shot(`${base}-${type}`, at), at);
    if (base === 'field-mid' && type === 'light') report.frames = await page.evaluate(frameGaps);
    await page.keyboard.press('Escape'); await wait(200);
    await away(); await page.mouse.up(); await wait(600);
  };
  for (const [spotName, g] of [['field', field], ['woods', woods]].filter(([n]) => SPOTS.includes(n))) {
    for (const cam of CAMS) {
      await away();
      await page.evaluate(([x, y, dist, el, c]) => window.__strike.lookFrom({ at: { x, y }, az: c.az, el: el ?? c.el, dist }), [g.x, g.y, cam.dist, cam.el ?? null, playCam]);
      await wait(1500);
      const at = await page.evaluate(([x, y]) => window.__strike.screenOf(x, y), [g.x, g.y]);
      const base = `${spotName}-${cam.name}`;
      report.pxPerM[base] = await page.evaluate(([x, y]) => { const a = window.__strike.screenOf(x, y), b = window.__strike.screenOf(x + 10, y), c = window.__strike.screenOf(x, y + 10); return { east: Math.hypot(b.x - a.x, b.y - a.y) / 10, north: Math.hypot(c.x - a.x, c.y - a.y) / 10 }; }, [g.x, g.y]);
      const bare = await shot(`${base}-bare`, at);
      for (const type of ['light', 'heavy'].filter(t => UNITS.includes(t))) await gunShots(type, base, bare, at);
      // (The cursor while the LIGHT battery cools down: its pale ring and the arc it has rearmed, 40 %.)
      if (UNITS.includes('light')) {
        await away();
        await page.evaluate(() => { window.__strike.pickType('light'); window.__strike.stageCooldown(0, 0, 'cooldown', 0.4); }); await wait(300);
        await page.mouse.move(at.x, at.y, { steps: 6 }); await wait(900);
        await shot(`${base}-cool`, at);
        await page.evaluate(() => window.__strike.stageCooldown(0, 9, 'ready', 1)); await away(); await wait(300);
      }
      if (!UNITS.includes('hog')) continue;
      await page.evaluate(() => window.__strike.pickType('hog'));
      await wait(400);
      const ends = await page.evaluate(([x, y, h]) => ({ a: window.__strike.screenOf(x - h, y), b: window.__strike.screenOf(x + h, y) }), [g.x, g.y, HOG_HALF_M]);
      await page.mouse.move(ends.a.x, ends.a.y, { steps: 4 }); await wait(400);
      await page.mouse.down(); await page.mouse.move(ends.b.x, ends.b.y, { steps: 20 }); await wait(1100);
      if (base === 'field-mid') report.hogFrames = await page.evaluate(frameGaps);
      report.margins[`${base}-hog`] = measure(bare, await shot(`${base}-hog`, at), at);
      await page.keyboard.press('Escape'); await wait(200);
      await away(); await page.mouse.up(); await wait(600);
    }
  }
  // (A LIGHT call ordered over the field at mid zoom, the time stopped: its time ring round the aim, pending.)
  if (SPOTS.includes('field') && UNITS.includes('light') && !process.env.NOPENDING) {
    await away();
    await page.evaluate(([x, y, c]) => window.__strike.lookFrom({ at: { x, y }, az: c.az, el: c.el, dist: 650 }), [field.x, field.y, playCam]);
    await wait(1500);
    const at = await page.evaluate(([x, y]) => window.__strike.screenOf(x, y), [field.x, field.y]);
    await page.evaluate(() => window.__strike.pickType('light')); await wait(400);
    await page.mouse.move(at.x, at.y, { steps: 6 }); await wait(500);
    await page.mouse.down(); await wait(150); await page.mouse.up(); await wait(400);
    await away(); await wait(1200);
    for (const cam of CAMS) {
      await page.evaluate(([x, y, dist, el, c]) => window.__strike.lookFrom({ at: { x, y }, az: c.az, el: el ?? c.el, dist }), [field.x, field.y, cam.dist, cam.el ?? null, playCam]);
      await wait(1200);
      await shot(`field-${cam.name}-pending`, await page.evaluate(([x, y]) => window.__strike.screenOf(x, y), [field.x, field.y]));
    }
  }
} catch (e) { console.error(`aimShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
