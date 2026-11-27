// A place's world built behind the sand table (a video game; the one-page plan, part B): the table's page served by
// vite, headless on the GPU, vsync and the frame-rate limit off; while src/render/look/lookWorld.ts builds geisa's world
// on the page's renderer, every frame's time of the page (requestAnimationFrame to the next) is kept. Prints the build's
// time, its stages, and the page's frames over the build: median, p99, worst, those over 16.6 ms.
//
//   node tools/worldBehind.mjs [area] [patch]        WORLD_MAX_WORST=33 fails (exit 1) on a frame longer
//   WORLD_PROFILE=<file.cpuprofile>: a sampling CPU profile of the build
//   WORLD_TRIPS=3: the world built and freed that many times, the renderer's GPU memory read after each (a leak check)
//   WORLD_RUNG=n: the page held at rung n (warmed from WORLD_WARM_FROM, default 4, a laptop's start); its GPU memory
//   (tableMb, tableAndWorldMb, the largest allocations) counted at the WebGPU API; WORLD_MAX_MB=600 fails over it
import { existsSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';

const [area = 'pointalpha-1985', patch = 'patch-geisa'] = process.argv.slice(2);
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  // The page's real GPU allocations from its very start (the table's too), at the WebGPU API: every buffer and texture
  // made and not yet destroyed, in bytes.
  await page.addInitScript(WHO => {
    const live = new Map(), D = globalThis.GPUDevice?.prototype;
    if (!D) return;
    const track = (obj, bytes, label) => { live.set(obj, bytes); obj.__label = label; const d = obj.destroy.bind(obj); obj.destroy = () => { live.delete(obj); d(); }; return obj; };
    const cb = D.createBuffer, ct = D.createTexture;
    D.createBuffer = function (desc) { return track(cb.call(this, desc), desc.size, `buffer usage ${desc.usage} ${desc.size > 4e6 ? (desc.size / 1e6).toFixed(0) + 'MB' : 'small'}`); };
    // (Bytes a texel by format: the block-compressed ones a byte or half, the half floats 8 a texel at rgba.)
    const perTexel = f => (/^(bc1|bc4|etc2-rgb8unorm|eac-r11)/.test(f) ? 0.5 : /^(bc|astc-4x4|etc2|eac)/.test(f) ? 1 : /^astc/.test(f) ? 0.5 : /rgba32float/.test(f) ? 16 : /rgba16|rg32/.test(f) ? 8 : /^(r8|stencil8)/.test(f) ? 1 : /^(rg8|r16|depth16)/.test(f) ? 2 : 4);
    D.createTexture = function (desc) { const sz = desc.size, w = sz.width ?? sz[0], h = sz.height ?? sz[1] ?? 1, l = sz.depthOrArrayLayers ?? sz[2] ?? 1; return track(ct.call(this, desc), w * h * l * perTexel(desc.format) * (desc.mipLevelCount > 1 ? 1.33 : 1) * (desc.sampleCount ?? 1), `texture ${w}x${h}x${l} ${desc.format} mips${desc.mipLevelCount ?? 1} s${desc.sampleCount ?? 1}${globalThis.__whoMade && w * h >= 1e6 ? ' @' + (new Error().stack ?? '').split(/\n/).slice(2, 80).map(x => x.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\//, '').replace(/\?[^:]*:/, ':')).filter(x => !/node_modules/.test(x)).slice(0, 3).join(' < ') : ''}`); };
    // (WORLD_WHO=1: a screen-sized texture's makers in the game's own code named in its line.)
    globalThis.__whoMade = WHO;
    if (WHO) Error.stackTraceLimit = 80;
    globalThis.__gpuTop = () => { const k = {}; for (const [o, b] of live) { const e = k[o.__label] ??= { n: 0, mb: 0 }; e.n++; e.mb += b / 1e6; } return Object.entries(k).sort((x, y) => y[1].mb - x[1].mb).slice(0, 18).map(([l, v]) => `${v.n} x ${l} = ${v.mb.toFixed(0)} MB`); };
    globalThis.__gpuMb = () => Math.round([...live.values()].reduce((a, b) => a + b, 0) / 1e6);
  }, Boolean(process.env.WORLD_WHO));
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // (WORLD_RUNG=n: the table and the view held at rung n, a laptop's, for its memory.)
  const rung = process.env.WORLD_RUNG;
  await page.goto(`${server.resolvedUrls.local[0]}look/game.html${rung !== undefined ? `?rung=${rung}&warmFrom=${process.env.WORLD_WARM_FROM ?? 4}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForTimeout(2000);
  const prof = process.env.WORLD_PROFILE, cdp = prof ? await page.context().newCDPSession(page) : null;
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  const r = await page.evaluate(async ({ area, patch }) => {
    const { pageGpu } = await import('/src/game/gpu.ts'), { prepareLookWorld } = await import('/src/render/look/lookWorld.ts');
    window.__tableMb = window.__gpuMb?.() ?? null;
    const gpu = await pageGpu(), ms = [], t0 = performance.now();
    let last = performance.now(), done = false;
    const world = prepareLookWorld(gpu, { area, patch }, new AbortController().signal);
    world.ready.then(() => { done = true; }, e => { done = true; ms.error = String(e); });
    while (!done && performance.now() - t0 < 120000) { await new Promise(f => requestAnimationFrame(f)); const n = performance.now(); ms.push(n - last); last = n; }
    const buildS = (performance.now() - t0) / 1000, sorted = [...ms].sort((a, b) => a - b), n = sorted.length;
    const stages = window.__look?.stages ?? null, withWorldMb = window.__gpuMb?.() ?? null, tableMb = window.__tableMb ?? null, top = window.__gpuTop?.() ?? null;
    // The battle's first frames on the world built (the warm-up's proof: nothing built in them): 60 draws of the view,
    // each one's main-thread time.
    const view = await world.view.catch(() => null), first = [];
    if (view) {
      const snap = t => ({ clock: { time: t, speed: 1, isPaused: false }, camera: { at: { x: 614, y: -5069 }, az: -1.42, el: 0.9, dist: 1600 }, units: [], bursts: [], marks: [], aircraft: [], missiles: [], aaGuns: [], aaMissiles: [] });
      for (let k = 0; k < 60; k++) { const a = performance.now(); view.draw(snap(k / 60)); first.push(+(performance.now() - a).toFixed(1)); await new Promise(f => setTimeout(f, 20)); }
    }
    let disposeError = null;
    try { world.dispose(); } catch (e) { disposeError = String(e.stack ?? e).slice(0, 600); }
    return { tableMb, tableAndWorldMb: withWorldMb, top, firstDraws: { worst: Math.max(...first, 0), over16: first.filter(v => v > 16.6).length, first5: first.slice(0, 5) }, disposeError, buildS: +buildS.toFixed(1), frames: n, median: +sorted[n >> 1].toFixed(1), p99: +sorted[Math.floor(n * 0.99)].toFixed(1), worst: +sorted[n - 1].toFixed(1), over: ms.filter(v => v > 16.6).length, over33: ms.filter(v => v > 33).length, longest: [...ms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ at: +(ms.slice(0, k).reduce((a, b) => a + b, 0) / 1000).toFixed(1), ms: +v.toFixed(0) })), stages, error: ms.error ?? null };
  }, { area, patch });
  if (cdp) { const { profile } = await cdp.send('Profiler.stop'); writeFileSync(prof, JSON.stringify(profile)); }
  console.log(JSON.stringify({ ...r, errors: errors.slice(0, 3) }));
  // The leak check: built and freed WORLD_TRIPS times, the GPU memory (three's own count) after each build and each free.
  const trips = Number(process.env.WORLD_TRIPS ?? 0);
  if (trips) {
    const mem = await page.evaluate(async ({ area, patch, trips }) => {
      const { pageGpu } = await import('/src/game/gpu.ts'), { prepareLookWorld } = await import('/src/render/look/lookWorld.ts');
      const gpu = await pageGpu();
      let read = () => { const m = gpu.renderer.info.memory, mb = v => Math.round((v ?? 0) / 1e6); return { textures: m.textures, geometries: m.geometries, mb: mb(m.total), tex: mb(m.texturesSize), attr: mb(m.attributesSize), index: mb(m.indexAttributesSize), uniforms: mb(m.uniformBuffersSize), programs: mb(m.programsSize), storage: mb(m.storageAttributesSize) }; };
      // The page's real GPU allocations, at the WebGPU API: every buffer and texture made and not yet destroyed, in bytes
      // (three's own counts count a buffer once for each view of it and never discount the views of one destroyed).
      const device = gpu.renderer.backend.device, gpuLive = new Map();
      const track = (obj, bytes, label) => { gpuLive.set(obj, bytes); obj.__label = label; const d = obj.destroy.bind(obj); obj.destroy = () => { gpuLive.delete(obj); d(); }; return obj; };
      const cb = device.createBuffer.bind(device), ct = device.createTexture.bind(device);
      device.createBuffer = desc => track(cb(desc), desc.size, `buffer ${desc.label ?? ''} usage ${desc.usage}`);
      device.createTexture = desc => { const sz = desc.size, w = sz.width ?? sz[0], h = sz.height ?? sz[1] ?? 1, l = sz.depthOrArrayLayers ?? sz[2] ?? 1; return track(ct(desc), w * h * l * 4 * (desc.mipLevelCount > 1 ? 1.33 : 1) * (desc.sampleCount ?? 1), `texture ${desc.label ?? ''} ${w}x${h}x${l} ${desc.format} s${desc.sampleCount ?? 1}${w >= 1000 && desc.format === 'rgba16float' ? ' @' + (new Error().stack ?? '').split(/\n/).slice(3, 12).map(l => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\//, '').replace(/\?[^:]*:/, ':')).join(' < ') : ''}`); };
      const realMb = () => Math.round([...gpuLive.values()].reduce((a, b) => a + b, 0) / 1e6);
      window.__realMb = realMb;
      const read0 = read;
      read = () => ({ ...read0(), realMb: realMb() });
      const out = [{ at: 'start', ...read() }];
      // (What three uploads gets a 'dispose' listener: those added during a build and never freed after it, listed.)
      const T = await import(performance.getEntriesByType('resource').map(e => e.name).find(n => /deps\/three_webgpu\.js/.test(n)));
      const add = T.EventDispatcher.prototype.addEventListener, live = new Set();
      // (Every GPU buffer the backend makes and frees, for the attributes left after a free.)
      const be = gpu.renderer.info, made = new Map();
      for (const fnName of Object.getOwnPropertyNames(Object.getPrototypeOf(be)).filter(n => /^create\w*Attribute$/.test(n))) {
        const f = be[fnName]; if (!f) continue;
        be[fnName] = function (attr, ...rest) { const a = attr; made.set(a, `${fnName.replace('create', '')} ${a.constructor.name} items ${a.array?.length ?? 0} x${a.itemSize ?? a.stride ?? ''} ${(a.array?.byteLength ?? 0) >> 20}MB ${attr.name ?? ''}`); return f.call(this, attr, ...rest); };
      }
      const destroy = be.destroyAttribute;
      be.destroyAttribute = function (attr) { made.delete(attr); return destroy.call(this, attr); };
      window.__made = made;
      T.EventDispatcher.prototype.addEventListener = function (type, fn) { if (type === 'dispose' && !this.__tracked) { this.__tracked = true; live.add(this); add.call(this, 'dispose', () => live.delete(this)); } return add.call(this, type, fn); };
      for (let k = 1; k <= trips; k++) {
        const w = prepareLookWorld(gpu, { area, patch }, new AbortController().signal);
        await w.ready;
        out.push({ at: `built ${k}`, ...read() });
        w.dispose();
        await new Promise(f => setTimeout(f, 500));
        out.push({ at: `freed ${k}`, ...read(), freed: window.__look?.freed ?? null, post: window.__look?.postFreed ?? null });
        if (k === 1) {
          const real = {}; for (const [o, b] of gpuLive) { const key = (o.__label ?? '?').replace(/\d{2,}x\d{2,}/, m => m); const r = real[key] ??= { n: 0, mb: 0 }; r.n++; r.mb += b / 1e6; }
          out.push({ at: 'real left after freed 1', kinds: Object.entries(real).sort((x, y) => y[1].mb - x[1].mb).slice(0, 20).map(([k, v]) => `${v.n} x ${k} = ${v.mb.toFixed(1)} MB`) });
          const kinds = {};
          for (const o of live) {
            if (!o.isTexture) continue;
            const w = o.image?.width ?? 0, h = o.image?.height ?? 0, d = o.image?.depth ?? 1, name = `${o.constructor?.name} ${w}x${h}x${d} ${o.name ?? ''} rt:${o.renderTarget ? o.renderTarget.constructor.name : '-'} src:${o.userData?.from ?? ''}`.trim();
            const k = kinds[name] ??= { n: 0, mb: 0 }; k.n++; k.mb += (w * h * d * 4) / 1e6;
          }
          const bufs = {}; for (const [a, label] of made) { const key = label.replace(/items \d+/, 'items N'); const b = bufs[key] ??= { n: 0, mb: 0 }; b.n++; b.mb += (a.array?.byteLength ?? 0) / 1e6; }
          out.push({ at: 'buffers left after freed 1', kinds: Object.entries(bufs).sort((x, y) => y[1].mb - x[1].mb).slice(0, 15).map(([k, v]) => `${v.n} x ${k} = ${v.mb.toFixed(0)} MB`) });
          out.push({ at: 'textures left after freed 1', kinds: Object.entries(kinds).sort((a, b) => b[1].mb - a[1].mb).slice(0, 20).map(([k, v]) => `${v.n} x ${k} = ${v.mb.toFixed(0)} MB`) });
        }
      }
      return out;
    }, { area, patch, trips });
    for (const m of mem) console.log(JSON.stringify(m));
    // The card's own used memory (nvidia-smi, where there is one), after each build and free: what three's counts cannot
    // see (its accounting counts a buffer once for each view of it, and frees views it never counts).
    const card = () => { try { return Number(execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).trim().split(/\s+/)[0]); } catch { return null; } };
    const seen = [{ at: 'start', cardMb: card() }];
    for (let k = 1; k <= trips; k++) {
      await page.evaluate(async ({ area, patch }) => { const { pageGpu } = await import('/src/game/gpu.ts'), { prepareLookWorld } = await import('/src/render/look/lookWorld.ts'); const w = prepareLookWorld(await pageGpu(), { area, patch }, new AbortController().signal); await w.ready; window.__world = w; }, { area, patch });
      await page.waitForTimeout(1500); seen.push({ at: `built ${k}`, cardMb: card() });
      await page.evaluate(() => { window.__world.dispose(); window.__world = null; });
      await page.waitForTimeout(3000); seen.push({ at: `freed ${k}`, cardMb: card() });
    }
    console.log(JSON.stringify({ card: seen }));
    // The gate: freed, the page's real GPU allocations back where the first free left them, within WORLD_GROW_MB.
    const freedReal = mem.filter(m => m.at.startsWith('freed')), most = Number(process.env.WORLD_GROW_MB ?? 8);
    if (freedReal.length > 1 && freedReal[freedReal.length - 1].realMb - freedReal[0].realMb > most) { console.error(`worldBehind: the page's GPU allocations grew over the trips, ${freedReal[0].realMb} -> ${freedReal[freedReal.length - 1].realMb} MB`); code = 1; }
    const built = seen.filter(m => m.at.startsWith('built') && m.cardMb !== null);
    if (built.length && seen[0].cardMb !== null) console.log(JSON.stringify({ worldMb: Math.max(...built.map(b => b.cardMb)) - seen[0].cardMb }));
    // (three's own counts are not the gate: they count a buffer once for each view of it, a pass's, and never discount
    // the views of a buffer already destroyed, so they grow where the card's memory does not.)
  }
  const most = Number(process.env.WORLD_MAX_WORST ?? NaN);
  if (!Number.isNaN(most) && r.worst > most) code = 1;
  // The laptop's budget (the lead, 2026-11-27: at most about 600 MB of GPU allocations for the table and one world at
  // the laptop's rungs): WORLD_MAX_MB=600 with WORLD_RUNG=4, 6 (L70) or 7 (L100) fails over it.
  const budget = Number(process.env.WORLD_MAX_MB ?? NaN);
  if (!Number.isNaN(budget) && r.tableAndWorldMb > budget) { console.error(`worldBehind: the table and the world hold ${r.tableAndWorldMb} MB of the GPU's memory, over ${budget}`); code = 1; }
} finally { await browser.close(); await server.close(); }
process.exit(code);
