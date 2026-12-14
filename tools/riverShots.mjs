/**
 * The Ulster at Geisa pictured along its whole course (in the strike video game; the owner, 2026-12-13: "a polishing
 * run needs to be done on the terrain all along the river ... the three bridges ... need to actually look like bridges
 * over a river"): the game's own page served by vite, headless on the GPU, GEISA's first mission on the big table
 * (patch-geisa-wide) at the full look (rung 0), the battle held still (speed 0, not the pause's grey), the stopwatch
 * left out. The cameras, by `set`:
 *
 * - `survey`: every 175 m along the river (src: the area's water lines, the Ulster's two in the table's box), a view at
 *   play zoom (`p<k>`, 800 m) and a close one across the water (`c<k>`, 170 m), and a top-down strip every 350 m
 *   (`t<k>`);
 * - `bridges`: the three crossings (south, town, north: the road bridges r5594, r16103 and the B278's r15558 south-west
 *   of Borsch, ULSTER's bridge to take, shot in `geisa-nw`), each close and at play zoom, and the B278 from Geisa to
 *   Borsch from above (`north-top`);
 * - `worst`: the spots named in `tools/riverSpots.json` (the survey's worst), close.
 *
 * Each shot `<out>/<name>.jpg` (1600 × 900).
 *
 *   node tools/riverShots.mjs <out folder> [survey | bridges | worst | <cameras.json>] [query, rung=0]
 *   RIVER_MISSION=<id>: every camera shot in that mission (geisa-south, ...)
 *
 * @module
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const [out, set = 'survey', query = 'rung=0'] = process.argv.slice(2);
if (!out) throw new Error('riverShots: node tools/riverShots.mjs <out folder> [survey | bridges | worst] [query]');
mkdirSync(out, { recursive: true });

/** The table's box (patch-geisa-wide), m. */
const BOX = { x0: -3260, y0: -5456, x1: 1900, y1: -2400 };
/** The Ulster through the table, south to north (the area's water lines in the box, joined). */
function ulster() {
  const w = JSON.parse(readFileSync('areas/pointalpha-1985/water.json', 'utf8'));
  const pts = w.lines.filter(l => l.kind === 'river').flatMap(l => l.pts).filter(p => p[0] > BOX.x0 && p[0] < BOX.x1 && p[1] > BOX.y0 - 60 && p[1] < BOX.y1);
  return pts.sort((a, b) => a[1] - b[1]);
}
/** Points every `step` m along `line`, each with its direction (unit, along the flow northward). */
function along(line, step) {
  const outPts = [];
  let carry = 0;
  for (let k = 1; k < line.length; k++) {
    const [ax, ay] = line[k - 1], [bx, by] = line[k], len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    for (let d = carry; d < len; d += step) outPts.push({ x: ax + ((bx - ax) * d) / len, y: ay + ((by - ay) * d) / len, ux: (bx - ax) / len, uy: (by - ay) / len });
    carry = (Math.ceil((len - carry) / step) * step + carry) - len;
  }
  return outPts;
}
/** A camera at `p` looking across the water from its west bank's side (az: the heading from north, toward east). */
const across = (p, dist, el) => ({ at: { x: Math.round(p.x), y: Math.round(p.y) }, az: Math.atan2(p.uy, -p.ux), el, dist });

/** The cameras by name for `set`, and the mission each is shot in. */
function cameras() {
  if (set === 'survey') {
    const views = {};
    along(ulster(), 175).forEach((p, k) => { views[`p${String(k).padStart(2, '0')}`] = across(p, 800, 0.8); views[`c${String(k).padStart(2, '0')}`] = across(p, 170, 0.45); });
    along(ulster(), 350).forEach((p, k) => { views[`t${String(k).padStart(2, '0')}`] = { at: { x: Math.round(p.x), y: Math.round(p.y) }, az: 0, el: 1.5, dist: 420 }; });
    return { 'geisa-hold': views };
  }
  if (set === 'bridges') {
    const b = (x, y, az) => ({ close: { at: { x, y }, az, el: 0.32, dist: 90 }, low: { at: { x, y }, az: az + 1.2, el: 0.18, dist: 70 }, play: { at: { x, y }, az, el: 0.8, dist: 700 } });
    const named = (pre, v) => Object.fromEntries(Object.entries(v).map(([k, c]) => [`${pre}-${k}`, c]));
    return {
      'geisa-hold': { ...named('south', b(614, -5392, -0.9)), ...named('town', b(914, -4228, 0.4)) },
      // (The B278's: in a riverside wood, so its close view stands higher, looking up the river from the south-west, and
      // its low one looks up the road from the south-south-east.)
      'geisa-nw': { ...named('north', { ...b(1479, -2718, -2.35), close: { at: { x: 1479, y: -2718 }, az: -2.35, el: 0.55, dist: 130 }, low: { at: { x: 1479, y: -2718 }, az: 2.62, el: 0.3, dist: 150 } }), 'north-top': { at: { x: 1150, y: -3550 }, az: 0, el: 1.55, dist: 2300 } },
    };
  }
  if (set === 'worst') return { 'geisa-hold': JSON.parse(readFileSync('tools/riverSpots.json', 'utf8')) };
  return { 'geisa-hold': JSON.parse(readFileSync(set, 'utf8')) };
}

/** The cameras of `set`, all shot in RIVER_MISSION when it is given (another mission's units on the same ground). */
function camerasIn() {
  const byMission = cameras(), only = process.env.RIVER_MISSION;
  return only ? { [only]: Object.assign({}, ...Object.values(byMission)) } : byMission;
}

const { server, origin } = await startVite();
const browser = await launchBrowser([...AWAKE_FLAGS]);
const save = wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']);
let code = 0;
const [VW, VH] = [1600, 900];
try {
  for (const [mission, views] of Object.entries(camerasIn())) {
    const page = await browser.newPage({ viewport: { width: VW, height: VH } });
    page.on('pageerror', e => { console.error(`riverShots: page error: ${e}`); code = 1; });
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`riverShots: ${m.text().slice(0, 300)}`); });
    await seedSave(page, save);
    await page.goto(`${origin}look/game.html?table&${query}&nowatch&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    await page.waitForTimeout(3000);
    await page.evaluate(() => window.__strike.setSpeed(0));
    await page.mouse.move(VW - 4, 4);
    for (const [name, camera] of Object.entries(views)) {
      for (let k = 0; k < 3; k++) { await page.evaluate(c => window.__strike.lookFrom(c), camera); await page.waitForTimeout(900); }
      const seen = await page.evaluate(c => ({ now: window.__strike.cameraNow(), at: window.__strike.screenOf(c.at.x, c.at.y) }), camera);
      console.log(`riverShots: ${name} camera ${JSON.stringify(seen)}`);
      const png = await page.screenshot();
      await sharp(png).jpeg({ quality: 84 }).toFile(join(out, `${name}.jpg`));
      console.log(`riverShots: ${mission} ${name} ${JSON.stringify(camera)}`);
    }
    await page.close();
  }
} catch (e) { console.error(`riverShots: ${e?.stack ?? e}`); code = 1; }
finally {
  await browser.close();
  await server.close();
}
process.exit(code);
