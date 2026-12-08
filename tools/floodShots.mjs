/**
 * The DAM mission's dam worn down, breached and its flood, pictured and timed in a real battle (in the strike video
 * game; src/render/flood/): the look's page served by vite, headless on the GPU, harz-2 started by its address. A PIG
 * lays its stick across the dam's crest as a player would, a few bombs at a time reaching it, until the rules breach it (src/rules/dam.ts): the shots at each stage of its wear, at the breach, a few seconds in and at the
 * flood's widest, from the valley below the dam and from over the valley, in play (a paused game's mood greys the
 * picture). The frames' pace in play from the breach and while the flood runs, and paused at two of its moments at
 * presets 0 and 5 (the sun's shadow maps drawn every frame, as in play).
 *
 *   node tools/floodShots.mjs <out folder> [query, rung=0]      VIEW=1366x768 by default; Run it through the heavy queue.
 *
 * Writes <out>/<n>-<moment>-<camera>.png, <out>/report.json and, with sharp, <out>/flood-sheet.png.
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, UNCAPPED_FLAGS, WEBGPU_FLAG, launchBrowser, startVite, watchErrors } from './lib/lookPage.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const [out, query = 'rung=0'] = process.argv.slice(2);
if (!out) throw new Error('floodShots: node tools/floodShots.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const [VW, VH] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
/** The cameras (`az` the way the camera looks, rad clockwise from north): from the valley below the dam looking up at
 * its face, and high over the valley looking up it to the dam. */
const CAMERAS = {
  face: { at: { x: -762, y: 6790 }, az: 2.35, el: 0.5, dist: 420 },
  close: { at: { x: -760, y: 6772 }, az: 2.35, el: 0.42, dist: 230 },
  valley: { at: { x: -790, y: 6900 }, az: 2.75, el: 0.6, dist: 720 },
};
/** The rules' crest (src/missions/harz/m2.json dam, along the drawn one). */
const CREST = [[-810, 6713], [-699, 6858]];
/** The stages pictured, by the wear they wait for (a share of the dam's hit points): each pass's bombs that land on the
 * crest, and where along it from its middle, m. */
const PASSES = [{ name: 'cracked', bombs: 2, at: -45 }, { name: 'spalling', bombs: 2, at: 35 }, { name: 'seeping', bombs: 3, at: -10 }, { name: 'breach', bombs: 4, at: 5 }];
/** The moments after the breach pictured, s. */
const AFTER = [{ name: 'breach', s: 1 }, { name: 'pouring', s: 4 }, { name: 'flood-8s', s: 8 }, { name: 'flood-30s', s: 30 }, { name: 'flood-widest', s: 125 }];


/** A sampled JS profile of `seconds` s with each frame's time: the functions' own time, ms, in the frames over 16.6 ms
 * and in the rest, and the long frames' times. */
async function profileFrom(page, seconds) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  // (Every pipeline and shader module made meanwhile, when and how long it held the main thread: the long frames'
  // usual cause is a material drawn the first time.)
  await page.evaluate(() => {
    window.__builds = [];
    const D = GPUDevice.prototype;
    for (const name of ['createRenderPipeline', 'createShaderModule', 'createComputePipeline', 'createRenderPipelineAsync']) {
      const was = D[name];
      D[name] = function (desc) { const t = performance.now(), r = was.call(this, desc); window.__builds.push([name, +t.toFixed(0), +(performance.now() - t).toFixed(1), String(desc?.label ?? desc?.code?.slice(0, 0) ?? '').slice(0, 60), desc?.code?.length ?? 0]); return r; };
    }
  });
  await page.evaluate(() => { window.__frameEnds = []; const each = () => { window.__frameEnds.push(performance.now()); if (window.__frameEnds.length < 100000) requestAnimationFrame(each); }; requestAnimationFrame(each); });
  await cdp.send('Profiler.start');
  const zero = await page.evaluate(() => performance.now());
  await page.waitForTimeout(seconds * 1000);
  const { profile } = await cdp.send('Profiler.stop');
  const ends = await page.evaluate(() => window.__frameEnds), builds = await page.evaluate(() => window.__builds);
  const long = [];
  for (let k = 1; k < ends.length; k++) if (ends[k] - ends[k - 1] > 16.6) long.push([ends[k - 1], ends[k]]);
  const nodeOf = new Map(profile.nodes.map(n => [n.id, n])), inLong = new Map(), rest = new Map();
  let t = profile.startTime;
  profile.samples.forEach((id, k) => {
    t += profile.timeDeltas[k] ?? 0;
    const at = zero + (t - profile.startTime) / 1000, call = nodeOf.get(id).callFrame;
    if (call.functionName === '(idle)') return;
    const name = `${call.functionName || '(anonymous)'} ${(call.url || '').replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, '')}:${call.lineNumber}`;
    const into = long.some(([a, b]) => at >= a && at < b) ? inLong : rest;
    into.set(name, (into.get(name) ?? 0) + (profile.timeDeltas[k] ?? 0) / 1000);
  });
  const top = m => [...m].sort((p, q) => q[1] - p[1]).slice(0, 25).map(([n, ms]) => `${ms.toFixed(1)} ms  ${n}`);
  return { builds: builds.map(([n, at, ms, label, size]) => [n, +(at - zero).toFixed(0), ms, label, size]), frames: ends.length, long: long.map(([a, b]) => [+(a - zero).toFixed(0), +(b - a).toFixed(1)]), inLong: top(inLong), rest: top(rest) };
}

const { server, origin } = await startVite();
const browser = await launchBrowser([...AWAKE_FLAGS, ...UNCAPPED_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { query, view: `${VW}x${VH}`, passes: [], shots: [], paces: {}, errors: [] };
let code = 0, n = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  const watch = watchErrors(page, { tag: 'floodShots', errors: report.errors });
  await page.goto(`${origin}look/game.html?${query}&mission=harz-2`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 420000 });
  await page.waitForTimeout(5000);
  const look = name => page.evaluate(c => window.__strike.lookFrom(c), CAMERAS[name]);
  const shoot = async (moment, cameras = ['face']) => {
    n++;
    for (const c of cameras) {
      await look(c);
      await page.mouse.move(VW - 4, 4);
      await page.waitForTimeout(700);
      const path = join(out, `${String(n).padStart(2, '0')}-${moment}-${c}.png`);
      await page.screenshot({ path });
      report.shots.push({ moment, camera: c, path, time: await page.evaluate(() => +window.__strike.time().toFixed(1)), dam: await page.evaluate(() => window.__strike.damNow()) });
    }
    await look('face');
  };
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const tick = () => { const now = performance.now(); g.push(now - last); last = now; if (now - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ frames: g.length, median: +g[g.length >> 1].toFixed(2), p99: +g[Math.floor(g.length * 0.99)].toFixed(2), worst: +g[g.length - 1].toFixed(2), over: g.filter(v => v > 16.6).length }); } }; requestAnimationFrame(tick); }), ms);
  const isPaused = () => page.evaluate(() => window.__strike.isPaused());
  const pause = async on => { if ((await isPaused()) !== on) await page.keyboard.press('KeyP'); };
  /** Paused at this moment, the frames' pace at presets 0 and 5 (the shadow maps marked changed every frame). */
  const presetPaces = async label => {
    await pause(true);
    const presets = await page.evaluate(async () => (await import('/src/render/core/quality.ts')).RUNGS.map(r => { const o = { ...r }; delete o.name; return o; }));
    await page.evaluate(async () => { if (window.__floodShadows) return; window.__floodShadows = true; const { markShadowsChanged } = await import('/src/render/core/shadowWatch.ts'); const each = () => { markShadowsChanged(); requestAnimationFrame(each); }; each(); });
    for (const k of [0, 5, 0]) {
      await page.evaluate(r => window.__strike.setGraphics(r), presets[k]);
      await page.waitForTimeout(2500);
      (report.paces[label] ??= []).push({ preset: k, ...(await paces(3000)) });
    }
    await pause(false);
  };
  await look('face');
  report.paces.standing = await paces(4000);
  await shoot('intact', ['close', 'face', 'valley']);
  // The passes: each stick laid across the crest, from the valley out over the lake, so that `bombs` of its ten (15 m
  // apart) land within a Mk 82's reach of it; each waited for until the dam's wear moves.
  const length = Math.hypot(CREST[1][0] - CREST[0][0], CREST[1][1] - CREST[0][1]), along = [(CREST[1][0] - CREST[0][0]) / length, (CREST[1][1] - CREST[0][1]) / length];
  const dir = [along[1], -along[0]], middle = [(CREST[0][0] + CREST[1][0]) / 2, (CREST[0][1] + CREST[1][1]) / 2];
  for (const pass of PASSES) {
    const x = [middle[0] + along[0] * pass.at, middle[1] + along[1] * pass.at];
    const before = (await page.evaluate(() => window.__strike.damNow())).damage, last = -22.5 + 15 * (pass.bombs - 1), first = last - 135;
    const from = { x: x[0] + dir[0] * first, y: x[1] + dir[1] * first }, to = { x: x[0] + dir[0] * last, y: x[1] + dir[1] * last };
    let ordered = false;
    for (let k = 0; k < 6 && !ordered; k++) { await page.evaluate(() => window.__strike.setMoney(99999)); ordered = await page.evaluate(([t, a, b]) => window.__strike.strikeLine(t, a, b), ['pig', from, to]); if (!ordered) await page.waitForTimeout(2000); }
    const t0 = Date.now();
    await page.waitForFunction(b => { const d = window.__strike.damNow(); return d.damage > b + 1e-6 || !!d.breach; }, before, { timeout: 90000, polling: 100 }).catch(() => null);
    const dam = await page.evaluate(() => window.__strike.damNow());
    report.passes.push({ ...pass, ordered, waited: Date.now() - t0, damage: +dam.damage.toFixed(3), breach: dam.breach });
    console.log(`floodShots: ${pass.name}: ${JSON.stringify(report.passes.at(-1))}`);
    if (dam.breach) break;
    // (Once the bombs' smoke has blown off the face.)
    await page.waitForTimeout(14000);
    await shoot(pass.name, ['close']);
  }
  // The breach and the flood, from the breach's time in the game.
  await page.waitForFunction(() => !!window.__strike.damNow().breach, null, { timeout: 120000, polling: 100 });
  const breachT = (await page.evaluate(() => window.__strike.damNow())).breach.t;
  const waitFor = s => page.waitForFunction(t => window.__strike.time() >= t, breachT + s, { timeout: 300000, polling: 50 });
  // (PROFILE=1: no more shots; a sampled profile of the PROFILE_S s from the breach on, and what the frames over
  // 16.6 ms spent their time on, against the others.)
  if (process.env.PROFILE) report.profile = await profileFrom(page, Number(process.env.PROFILE_S ?? 12));
  // (The frames from the breach on: whether its first frames hitch.)
  report.paces.breach = await paces(700);
  for (const m of process.env.PROFILE ? [] : AFTER) {
    await waitFor(m.s);
    await shoot(m.name, m.s >= 8 ? ['face', 'valley'] : ['face']);
    if (m.name === 'flood-8s') {
      report.paces.floodInPlay = await paces(6000);
      // (The flood's own share of the frame in play: drawn and not, by turns, the same moments of the battle.)
      for (const on of [false, true, false, true]) { await page.evaluate(v => window.__strike.setFloodShown(v), on); (report.paces[on ? 'floodShown' : 'floodHidden'] ??= []).push(await paces(2500)); }
      await presetPaces('flood-10s');
    }
  }
  if (!process.env.PROFILE) await presetPaces('flood-widest');
  report.failed = watch.failed;
  if (watch.failed) code = 1;
} catch (e) { console.error(`floodShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
// The sheet: every shot in order, three across, each labelled.
if (report.shots.length) {
  const W = 683, H = 384, across = 3, rows = Math.ceil(report.shots.length / across);
  const tiles = await Promise.all(report.shots.map(async (s, k) => ({
    input: await sharp(s.path).resize(W, H).composite([{ input: Buffer.from(`<svg width="${W}" height="28"><rect width="${W}" height="28" fill="black" opacity="0.6"/><text x="8" y="20" font-family="Arial" font-size="17" fill="white">${s.moment} (${s.camera}) wear ${s.dam ? Math.round(s.dam.damage * 100) : '-'}%${s.dam?.breach ? `, +${(s.time - s.dam.breach.t).toFixed(1)} s` : ''}</text></svg>`), top: 0, left: 0 }]).png().toBuffer(),
    left: (k % across) * W, top: Math.floor(k / across) * H,
  })));
  await sharp({ create: { width: W * across, height: H * rows, channels: 3, background: '#000' } }).composite(tiles).png().toFile(join(out, 'flood-sheet.png'));
}
console.log(`floodShots: ${JSON.stringify({ passes: report.passes, paces: report.paces, errors: report.errors.length })}`);
process.exit(code);
