/**
 * The dive from the sand table into the battle, a frame every 100 ms (a video game; the table–battle match, for the
 * lead's review): the look's page served by vite (closed at the end), headless on the GPU, a new game; mission <id>
 * picked and its world built behind the table, the table's time held while each step is pictured and measured (five
 * frames each, the GPU waited for: the step's cost), then the battle's first frames after the hand-over, and one
 * after a single turn of the wheel out (`battle-wheel.png`: the camera's distance before and after it in the report, so
 * a jump at the first zoom shows).
 *
 *   node tools/diveShots.mjs <out folder> [mission, geisa-hold] [query, e.g. rung=6] [W x H]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { UNCAPPED_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], id = process.argv[3] ?? 'geisa-hold', query = process.argv[4] ?? '';
const [W, H] = (process.argv[5] ?? '1280x720').split('x').map(Number);
if (!out) throw new Error('diveShots: node tools/diveShots.mjs <out folder> [mission] [query] [WxH]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ port: 5393 });
const browser = await launchBrowser(UNCAPPED_FLAGS);
const report = { query, steps: [], table: null, battle: null, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`diveShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text()); console.error(`diveShots: ${m.text()}`); } });
  // (DIVE_WRITES=1: every GPU buffer write over 50 ms, its size and its maker in the game's own code.)
  if (process.env.DIVE_WRITES) await page.addInitScript(() => {
    const Q = globalThis.GPUQueue?.prototype;
    if (!Q) return;
    const own = Q.writeBuffer;
    globalThis.__slowWrites = [];
    const D = globalThis.GPUDevice.prototype, sync = D.createRenderPipeline, asyncMade = D.createRenderPipelineAsync, sh = D.createShaderModule;
    globalThis.__made = { sync: [], async: 0, shaders: 0 };
    D.createRenderPipeline = function (desc) { const t = performance.now(); const r = sync.call(this, desc); globalThis.__made.sync.push({ at: Math.round(t), label: desc.label, targets: (desc.fragment?.targets ?? []).map(x => x?.format).join("+"), depth: desc.depthStencil?.format, samples: desc.multisample?.count, prim: desc.primitive?.cullMode }); return r; };
    D.createRenderPipelineAsync = function (desc) { globalThis.__made.async++; return asyncMade.call(this, desc); };
    D.createShaderModule = function (desc) { globalThis.__made.shaders++; return sh.call(this, desc); };
    Error.stackTraceLimit = 60;
    Q.writeBuffer = function (buffer, offset, data, ...rest) {
      const t = performance.now();
      const r = own.call(this, buffer, offset, data, ...rest);
      const ms = performance.now() - t;
      if (ms > 50) globalThis.__slowWrites.push({ at0: Math.round(t), ms: Math.round(ms), bytes: data?.byteLength ?? 0, size: buffer.size, label: buffer.label, at: (new Error().stack ?? '').split('\n').map(l => l.trim()).filter(l => /src\/|three/.test(l)).slice(0, 8).map(l => l.replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\//, '').replace(/\?[^:]*:/, ':')).join(' < ') });
      return r;
    };
  });
  // (DIVE_WON=geisa-hold,geisa-nw,...: a save with those missions won, the next chapters open; else a new game.)
  const won = (process.env.DIVE_WON ?? '').split(',').filter(Boolean), save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(won.map(m => [m, { won: true, stars: [true, true, true], bestKills: 10 }])) };
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); if (Object.keys(s.missions).length) localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
  if (process.env.DIVE_LAY) { const c = await page.context().newCDPSession(page); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 100 }); c.on('Profiler.consoleProfileFinished', e => writeFileSync(process.env.DIVE_LAY, JSON.stringify(e.profile))); }
  await page.goto(`${origin}look/game.html?table&${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.evaluate(m => { window.__table.paces(); window.__table.pick(m); }, id);
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 500 });
  // The world laid in on the table: the table's own frames while it was (its pacing: none may stall).
  await page.evaluate(() => window.__table.paces());
  // (DIVE_PROFILE=<file>: a CPU profile of the laying in.)
  const cdp = process.env.DIVE_PROFILE ? await page.context().newCDPSession(page) : null;
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start'); }
  await page.waitForFunction(() => !window.__table.model || window.__table.model().shown, null, { timeout: 120000, polling: 200 });
  await page.waitForTimeout(1500);
  const laid = await page.evaluate(() => window.__table.paces());
  if (process.env.DIVE_WRITES) console.log('diveShots: pipelines', JSON.stringify(await page.evaluate(() => ({ async: globalThis.__made.async, shaders: globalThis.__made.shaders, sync: globalThis.__made.sync.length, last: globalThis.__made.sync.slice(-15), slowAt: globalThis.__slowWrites.map(w => w.at0) })))); 
  if (process.env.DIVE_WRITES) console.log('diveShots: slow writes', JSON.stringify(await page.evaluate(() => globalThis.__slowWrites.slice(0, 12)), null, 1));
  if (cdp) { const { profile } = await cdp.send('Profiler.stop'); writeFileSync(process.env.DIVE_PROFILE, JSON.stringify(profile)); }
  report.attach = { frames: laid.length, worstMs: Math.round(Math.max(0, ...laid)), over25: laid.filter(v => v > 25).length, over50: laid.filter(v => v > 50).length };
  console.log(`diveShots: the world laid in on the table, its frames ${JSON.stringify(report.attach)}`);
  await page.waitForTimeout(1000);
  report.model = await page.evaluate(() => window.__table.model?.());
  console.log(`diveShots: model ${JSON.stringify(report.model ?? null)}`);
  writeFileSync(join(out, 'model.json'), JSON.stringify(report.model ?? null));
  report.table = await page.evaluate(() => window.__table.frames(30));
  await page.screenshot({ path: join(out, 'table.png') });
  console.log(`diveShots: the table with the world, ${JSON.stringify(report.table)}`);
  if (process.env.DIVE_STILL) throw new Error('DIVE_STILL: the table only');
  // (DIVE_LIVE=1: the dive as played, its time not held: every frame's gap from the press of Start to 'strike:landed'
  // (the lead: continuous frames, no frozen stretch), then the battle's first frames.)
  if (process.env.DIVE_LIVE) {
    const lc = process.env.DIVE_PROFILE ? await page.context().newCDPSession(page) : null;
    if (lc) { await lc.send('Profiler.enable'); await lc.send('Profiler.setSamplingInterval', { interval: 500 }); await lc.send('Profiler.start'); }
    report.live = await page.evaluate(m => new Promise(done => {
      const gaps = [], t0 = performance.now();
      let last = t0, landedAt = null;
      addEventListener('strike:landed', () => { landedAt = performance.now(); }, { once: true });
      const tick = () => { const n = performance.now(); gaps.push(n - last); last = n; if (landedAt !== null || n - t0 > 30000) { done({ toLandedMs: landedAt === null ? null : Math.round(landedAt - t0), frames: gaps.length, worstMs: Math.round(Math.max(...gaps)), over25: gaps.filter(g => g > 25).length, over50: gaps.filter(g => g > 50).length, worst5: [...gaps].sort((a, b) => b - a).slice(0, 5).map(Math.round) }); return; } requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      globalThis.__liveAt = performance.now();
      window.__table.start(m);
    }), id);
    console.log(`diveShots: live, Start to landed ${JSON.stringify(report.live)}`);
    if (process.env.DIVE_WRITES) console.log('diveShots: live pipelines made at once', JSON.stringify(await page.evaluate(() => { const t = globalThis.__liveAt ?? 0; return globalThis.__made.sync.filter(x => x.at >= t).map(x => `${x.label} ${x.targets} ${x.depth} s${x.samples}`); })));
    if (lc) { const { profile } = await lc.send('Profiler.stop'); writeFileSync(process.env.DIVE_PROFILE, JSON.stringify(profile)); }
    throw new Error('DIVE_LIVE: done');
  }
  // The dive, its time held: started at t, pictured every 100 ms to its end (DIVE_S 1.8 s) and a little after.
  const t = await page.evaluate(() => { const t = 1000; window.__table.at(t); return t; });
  await page.evaluate(() => window.__table.frames(2));
  // (Started as a press of the start key would: the dive, then the battle on the page.)
  const handed = page.evaluate(m => { window.__table.start(m); return true; }, id);
  for (let k = 0; k <= 18; k++) {
    await page.evaluate(at => window.__table.at(at), t + k * 0.1);
    const cost = await page.evaluate(() => window.__table.frames(5));
    const name = `dive-${String(k).padStart(2, '0')}.png`;
    await page.screenshot({ path: join(out, name) });
    report.steps.push({ at: +(k * 0.1).toFixed(1), name, ...cost });
    console.log(`diveShots: ${name} ${JSON.stringify(cost)}`);
  }
  await page.evaluate(at => window.__table.at(at), t + 2.5);
  await page.waitForTimeout(100);
  await page.evaluate(() => window.__table.at(null));
  report.handed = await Promise.race([handed, new Promise(r => setTimeout(() => r('timeout'), 20000))]);
  // The battle's first frames after the hand-over (the cross-fade, then the battle).
  let was = 0;
  for (const [k, ms] of [0, 150, 300, 600, 1500].entries()) {
    await page.waitForTimeout(ms - was);
    was = ms;
    await page.screenshot({ path: join(out, `battle-${k}.png`) });
  }
  console.log(`diveShots: handed over ${report.handed}`);
  // One turn of the wheel out over the middle of the screen, as the player's first zoom after the dive.
  const before = await page.evaluate(() => window.__strike?.cameraNow().dist ?? null);
  await page.mouse.move(W / 2, H / 2);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, 'battle-wheel.png') });
  report.wheel = { before, after: await page.evaluate(() => window.__strike?.cameraNow().dist ?? null) };
  console.log(`diveShots: one turn of the wheel out, the camera's distance ${JSON.stringify(report.wheel)}`);
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
