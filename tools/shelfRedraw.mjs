/**
 * The unit shelf's cost while its rings fill (in the strike video game): one battle with calls on the lead column kept
 * coming (a call every STRIKE_S of game time, money topped up), so units are away and reloading the whole run; at each
 * preset asked, ROUNDS readings of:
 *   - `pace`: the frames' own interval, uncapped (median and p90 of SAMPLES);
 *   - a sampled CPU profile over PROFILE_MS, ms a frame: the main thread busy, the unit shelf's draws (`drawShelf`,
 *     `drawShelfRings`, shelf.ts) and inside them the shelf lamp's shadow map (three's `updateShadow`);
 *   - `drawn`: the shelf's whole draws and rings' passes over the reading (none on a checkout without the count);
 * and then `bench`: one whole draw (its shadow held) and one rings' pass, CPU ms each (shelf.ts timeDraws).
 *   - `away` and `reloading`: the stands away (their aircraft in the world) and reloading as the reading ends.
 * The calls go to aircraft only (a battery firing its 99 rounds keeps the shelf moving every frame), nothing picked.
 * The shelf is drawn as the battle draws it (never held drawing every frame).
 *
 *   node tools/shelfRedraw.mjs <out .json> [mission, harz-2] [preset ...]   (default presets: 5 0)
 *
 * In the environment: `ROOT` the checkout served (default this one), `SIZE=WxH` (default 1920x1080), `DPR` (default 1),
 * `ROUNDS` (default 3), `SDG_EXTRA_FLAGS`
 * (lookPage.mjs). Run it through the heavy queue.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [out, mission = 'harz-2', ...presetArgs] = process.argv.slice(2);
if (!out) throw new Error('shelfRedraw: node tools/shelfRedraw.mjs <out .json> [mission] [preset ...]');
const presets = (presetArgs.length ? presetArgs : ['5', '0']).map(Number);
const DPR = Number(process.env.DPR ?? 1), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
const ROUNDS = Number(process.env.ROUNDS ?? 3), SAMPLES = 120, PROFILE_MS = 3000, STRIKE_S = 20;
const ROOT = process.env.ROOT ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = ['hog', 'pig'];
const median = a => { const s = [...a].sort((p, q) => p - q); return +s[Math.floor(s.length / 2)].toFixed(2); };

/** The profile's ms a frame: busy, inside the shelf's draw, and the lamp's shadow inside it (each counted once a sample). */
function profileOf(profile, frames) {
  const node = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map(), own = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  profile.samples.forEach((id, k) => own.set(id, (own.get(id) ?? 0) + (profile.timeDeltas[k] ?? 0)));
  const sums = { busy: 0, drawShelf: 0, shelfShadow: 0 };
  for (const [id, us] of own) {
    if (node.get(id).callFrame.functionName === '(idle)') continue;
    sums.busy += us;
    let isShadow = false, isShelf = false;
    for (let at = id; at !== undefined; at = parent.get(at)) {
      const c = node.get(at).callFrame, url = c.url.replace(/\?.*$/, '');
      if (c.functionName === 'updateShadow') isShadow = true;
      if (/^drawShelf(Rings)?$/.test(c.functionName) && /ui\/shelf\/shelf\.ts$/.test(url)) isShelf = true;
    }
    if (isShelf) sums.drawShelf += us;
    if (isShelf && isShadow) sums.shelfShadow += us;
  }
  return Object.fromEntries(Object.entries(sums).map(([k, us]) => [k, +(us / 1000 / frames).toFixed(2)]));
}

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { mission, size: `${W}x${H}@${DPR}`, samples: SAMPLES, profileMs: PROFILE_MS, presets: {}, errors: [] };
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  page.on('console', msg => { if (msg.type() === 'error') console.error(`console: ${msg.text().slice(0, 300)}`); });
  await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8&rung=${presets[0]}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  // (Played fast to the column's coming in, then at x1 with calls kept coming on its lead, the money topped up: units
  // away and reloading through every reading.)
  await page.keyboard.press(']');
  report.firstCallS = await page.evaluate(async () => {
    for (let k = 0; k < 1200; k++) { await new Promise(r => setTimeout(r, 100)); window.__strike.setMoney(99999); if (window.__strike.strikeLead('hog')) return +window.__strike.time().toFixed(1); }
    return null;
  });
  await page.keyboard.press('[');
  await page.evaluate(({ types, every }) => {
    let next = window.__strike.time() + every, k = 1;
    setInterval(() => {
      const t = window.__strike.time();
      if (t < next) return;
      window.__strike.setMoney(99999);
      if (window.__strike.strikeLead(types[k % types.length])) { k++; next = t + every; }
    }, 200);
  }, { types: TYPES, every: STRIKE_S });
  // (Nothing picked: a picked aircraft hovers over its stand, drawing the whole shelf every frame whatever its ring.)
  await page.evaluate(() => { window.__strike.pick(-1); window.__strike.lookAtLead(); });
  await page.waitForTimeout(10000);
  report.adapter = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? [a.info?.vendor, a.info?.architecture].filter(Boolean).join(' ') : null; });
  const presetsOf = await page.evaluate(async () => (await import('/src/render/core/quality.ts')).RUNGS.map(r => { const o = { ...r }; delete o.name; return o; }));
  for (const k of presets) {
    await page.evaluate(r => window.__strike.setGraphics(r), presetsOf[k]);
    await page.waitForTimeout(4000);
    const rows = [];
    for (let n = 0; n < ROUNDS; n++) {
      const pace = await page.evaluate(async count => {
        const frame = () => new Promise(r => requestAnimationFrame(r)), list = [];
        let t = performance.now();
        while (list.length < count) { await frame(); const now = performance.now(); list.push(now - t); t = now; }
        return list;
      }, SAMPLES);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
      const [f0, d0] = await page.evaluate(() => [window.__strike.frames(), window.__shelf?.draws?.() ?? null]);
      await cdp.send('Profiler.start');
      await page.waitForTimeout(PROFILE_MS);
      const { profile } = await cdp.send('Profiler.stop');
      const [f1, d1] = await page.evaluate(() => [window.__strike.frames(), window.__shelf?.draws?.() ?? null]);
      const frames = f1 - f0, drawn = d0 && d1 ? { full: d1.full - d0.full, rings: d1.rings - d0.rings } : null;
      await cdp.detach();
      const stands = await page.evaluate(() => window.__shelf?.moments() ?? []);
      const sorted = [...pace].sort((p, q) => p - q);
      const row = {
        gameS: await page.evaluate(() => +window.__strike.time().toFixed(1)), pace: median(pace), p90: +sorted[Math.floor(sorted.length * 0.9)].toFixed(2),
        ...profileOf(profile, frames), frames, drawn,
        away: stands.filter(s => s.id && !s.isGun && (!s.isOn || s.flight)).length, reloading: stands.filter(s => s.low > 0).length,
      };
      rows.push(row);
      console.log(`preset ${k}`, JSON.stringify(row));
    }
    // (Each kind of the shelf's draw timed alone, 200 in a row, three times, where the shelf can: shelf.ts timeDraws.)
    const bench = [];
    for (let n = 0; n < 3; n++) bench.push(await page.evaluate(() => window.__shelf.timeDraws?.(200) ?? null));
    console.log(`preset ${k} draws, CPU ms each`, JSON.stringify(bench));
    const sum = Object.fromEntries(['pace', 'p90', 'busy', 'drawShelf', 'shelfShadow'].map(key => [key, median(rows.map(r => r[key]))]));
    report.presets[k] = { rows, median: sum, bench };
    console.log(`preset ${k} median`, JSON.stringify(sum));
  }
  await context.close();
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(out, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
