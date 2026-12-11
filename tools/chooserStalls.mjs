/**
 * The chooser's worst frames (in the strike video game; the dossier screen's stalls, 2026-12-09): the game opened on
 * the chooser as the owner does, every frame's time recorded from the page's start, and a sampled CPU profile over the
 * same span. After the table is ready, for SECONDS s: the worst frames, the frames over 100 and over 50 ms, and each
 * of the longest busy stretches of the main thread with the functions it spent its time in (own time and the
 * outermost of a few named ones: loadShelf, warmInSlices, the node builder's build). Then the battle as the owner
 * starts one (the first dossier, geisa-hold's start): its frames over its first BATTLE_S s, from the view's own frame log
 * (worst, over 100 and over 50 ms). Run it through the heavy queue.
 *
 *   node tools/chooserStalls.mjs <out .json> [preset, 5] [rounds, 2]
 *
 * In the environment: `SIZE=WxH` (default 1366x768), `SDG_EXTRA_FLAGS` the machine's own Chrome flags (lookPage.mjs),
 * `BATTLE=0` no battle, `STALL_MS=<ms>` one frame held that long at 3 s of battle time (the check's own test).
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const [out, preset = '5', roundsArg = '2'] = process.argv.slice(2);
if (!out) throw new Error('chooserStalls: node tools/chooserStalls.mjs <out .json> [preset] [rounds]');
const [W, H] = (process.env.SIZE ?? '1366x768').split('x').map(Number), SECONDS = 40, BATTLE_S = 10;
/** The functions whose time is counted with all they call (the outermost call). */
const INCLUSIVE = ['loadShelf', 'warmInSlices', 'build', 'getForRender', 'compileAsync', 'fromEquirectangular', 'fromCubemap', '_fromTexture', 'generateMipmaps', 'getNodeBuilderState', 'getForRenderAsync'];

/** The busy stretches of `profile` over `minMs` (samples not idle in a row), longest first, each with its top own-time
 * functions and the INCLUSIVE ones. */
function stretchesOf(profile, minMs) {
  const byId = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const runs = [];
  let run = null, clock = 0;
  profile.samples.forEach((id, k) => {
    const dt = (profile.timeDeltas[k] ?? 0) / 1000; clock += dt; const name = byId.get(id).callFrame.functionName;
    if (name === '(idle)' || name === '(program)' && dt > 4) { if (run && run.ms >= minMs) runs.push(run); run = null; return; }
    run ??= { ms: 0, at: clock, self: new Map(), inclusive: new Map(), all: new Map() };
    run.ms += dt;
    const f = byId.get(id).callFrame, key = `${f.functionName || '(anon)'} ${f.url.split('/').pop().replace(/\?.*$/, '')}:${f.lineNumber}`;
    run.self.set(key, (run.self.get(key) ?? 0) + dt);
    const seenAll = new Set();
    for (let n = id; n !== undefined; n = parent.get(n)) { const c = byId.get(n).callFrame, k3 = `${c.functionName || '(anon)'} ${c.url.split('/').pop().replace(/\?.*$/, '')}:${c.lineNumber}`; if (!seenAll.has(k3)) { seenAll.add(k3); run.all.set(k3, (run.all.get(k3) ?? 0) + dt); } }
    const seen = new Set();
    for (let n = id; n !== undefined; n = parent.get(n)) { const c = byId.get(n).callFrame, nm = c.functionName; if (INCLUSIVE.includes(nm) && !seen.has(nm)) { seen.add(nm); const k2 = `${nm} ${c.url.split('/').pop().replace(/\?.*$/, '')}:${c.lineNumber}`; run.inclusive.set(k2, (run.inclusive.get(k2) ?? 0) + dt); } }
  });
  if (run && run.ms >= minMs) runs.push(run);
  const top = m => [...m].sort((p, q) => q[1] - p[1]).slice(0, 18).map(([k, v]) => [k, +v.toFixed(1)]);
  return runs.sort((p, q) => q.ms - p.ms).slice(0, 8).map(r => ({ ms: +r.ms.toFixed(1), at: Math.round(r.at), inclusive: top(r.inclusive), self: top(r.self), all: [...r.all].sort((p, q) => q[1] - p[1]).slice(0, 60).map(([k, v]) => [k, +v.toFixed(1)]) }));
}

const { server, origin } = await startVite({ root: resolve(dirname(fileURLToPath(import.meta.url)), '..') });
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { preset, size: `${W}x${H}`, rounds: [], errors: [] };
try {
  for (let round = 0; round < Number(roundsArg); round++) {
    const context = await browser.newContext({ viewport: { width: W, height: H } });
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push(`${round}: ${String(e).slice(0, 300)}`));
    await page.addInitScript(() => {
      const f = (window.__chooserFrames = []);
      let last = performance.now();
      const tick = () => { const now = performance.now(); f.push([now - last, now]); last = now; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      if (location.search.includes('warmLog')) globalThis.__warmLog = true;
    });
    page.on('console', m => { if (m.text().startsWith('warmSlice')) console.log(m.text()); });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    await page.goto(`${origin}look/game.html?rung=${preset}${process.env.WARMLOG ? '&warmLog' : ''}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__table?.ready, null, { timeout: 240000 });
    const readyAt = await page.evaluate(() => performance.now()), builtMs = await page.evaluate(() => window.__table.builtMs ?? null);
    await page.waitForTimeout(SECONDS * 1000);
    const { profile } = await cdp.send('Profiler.stop');
    // (Then the battle, as the owner starts one: the first chapter's dossier, the world laid in, geisa-hold's sign and start;
    // its frames in its first BATTLE_S s of battle time, from the view's own log (lookView.ts: with `window.__frameLog` an
    // array, each drawn frame's ms, battle time and end pushed); `STALL_MS` in the environment: one frame held that long
    // at 3 s of battle time, the check's own test.)
    let battle = null;
    if (process.env.BATTLE !== '0') {
      try {
        await page.click('[data-chapter="0"]', { force: true });
        await page.waitForFunction(() => window.__table?.view === 'table', null, { timeout: 30000 });
        await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 240000 });
        await page.click('[data-mission="geisa-hold"]', { force: true });
        await page.waitForTimeout(1500);
        await page.evaluate(() => { window.__frameLog = []; });
        await page.click('[data-start="geisa-hold"]');
        if (process.env.STALL_MS) {
          await page.waitForFunction(() => (window.__strike?.time?.() ?? 0) > 3, null, { timeout: 120000 });
          await page.evaluate(ms => new Promise(done => requestAnimationFrame(() => { const t = performance.now(); while (performance.now() - t < ms); done(); })), Number(process.env.STALL_MS));
        }
        await page.waitForFunction(s => (window.__strike?.time?.() ?? 0) > s, BATTLE_S, { timeout: 120000 });
        const flat = await page.evaluate(() => window.__frameLog ?? []), frames = [];
        for (let k = 0; k + 2 < flat.length; k += 3) if (flat[k + 1] < BATTLE_S) frames.push({ ms: flat[k], at: flat[k + 1] });
        battle = { frames: frames.length, worst: frames.reduce((w, f) => (f.ms > w.ms ? f : w), { ms: 0, at: 0 }), over100: frames.filter(f => f.ms > 100).length, slow: frames.filter(f => f.ms > 50).length };
      } catch (e) { battle = { error: String(e).slice(0, 200) }; }
    }
    await cdp.detach();
    const log = await page.evaluate(() => window.__chooserFrames);
    const after = log.filter(([, at]) => at >= readyAt && at < readyAt + SECONDS * 1000).map(([ms, at]) => ({ ms: +ms.toFixed(1), at: Math.round(at - readyAt) }));
    const worst = [...after].sort((p, q) => q.ms - p.ms).slice(0, 6);
    const row = { round, builtMs, frames: after.length, worst, over100: after.filter(x => x.ms > 100).length, over50: after.filter(x => x.ms > 50).length, stretches: stretchesOf(profile, 50), readyAt: Math.round(readyAt), battle };
    console.log(JSON.stringify({ round, builtMs, frames: row.frames, worst: worst.map(x => `${x.ms}@${x.at}`), over100: row.over100, over50: row.over50, battle: battle && (battle.error ?? `worst ${Math.round(battle.worst.ms)}@${battle.worst.at.toFixed(2)}s, ${battle.over100} over 100, ${battle.slow} over 50 of ${battle.frames}`) }));
    for (const s of row.stretches.slice(0, 3)) console.log('  stretch', s.ms, JSON.stringify(s.inclusive.slice(0, 8)), JSON.stringify(s.self.slice(0, 8)));
    report.rounds.push(row);
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(out, JSON.stringify(report, null, 1));
console.log('errors', JSON.stringify(report.errors));
