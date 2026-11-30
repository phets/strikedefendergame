// The chapter screen's sand table pictured and measured (a video game): the look's page served by vite (closed at the
// end, no server left running), opened headless on the GPU with a seeded save, then
//   stills: over the table, a mission picked, the dive's end, after a purchase, a new game;
//   motion: frames every 120 ms through a pick and a dive;
//   rungs:  the frame time at each rung given (the GPU waited for each frame, and its own time from timestamps);
//   lamp:   the start lamp's three states; trip: three trips to the battle and back (the memory check's);
//   build:  Start pressed at once, at the first rung given: frames every BUILD_EVERY s through the world's build to the dive;
//   room:   the map room: the pull-back, a locked table, its unlocking, the switch to it (stills and room/ frames);
//   profile: the rebuild behind the result and the open() after it under the CPU profiler, every piece over 8 ms;
//   trees:  the upgrade tree grown out of a shelf stand's unit (made-up trees for every unit, two nodes a path, every
//           stand bought): VIPER (the left end), HOG (its next lens picked, then bought), the last HOG (the right end),
//           each dropped again; the frame times beside the same table with no tree up (TREE_ONLY=viper,hog: those only).
//
//   node tools/tableShots.mjs <out folder> [stills,motion,rungs] [rungs, e.g. 0,3,4,5,6,7] [W x H]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], what = (process.argv[3] ?? 'stills,motion,rungs').split(','), rungs = (process.argv[4] ?? '0,3,4,5,6,7').split(',').map(Number);
const [W, H] = (process.argv[5] ?? '1280x720').split('x').map(Number);
if (!out) throw new Error('tableShots: node tools/tableShots.mjs <out folder> [stills,motion,rungs] [rungs] [WxH]');
mkdirSync(out, { recursive: true });
// The lead's worst case: 7 of 12 stars, 690 to spend, the viper and the heavy battery bought, NIGHTFALL next.
const SEEDED = process.env.TABLE_SEED ? JSON.parse(process.env.TABLE_SEED) : { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-1': { won: true, stars: [true, true, true], bestKills: 900 }, 'geisa-2': { won: true, stars: [true, true, false], bestKills: 1200 }, 'geisa-3': { won: true, stars: [true, false, true], bestKills: 1500 } } };
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5392, strictPort: false, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/look/game.html`;
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--enable-precise-memory-info', '--js-flags=--expose-gc', '--enable-unsafe-webgpu', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...(what.includes('pace') ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });

/** A page on the chapter screen with `save` (none: a new game), `query` added. */
async function open(save, query = '') {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error(`tableShots: page error: ${e}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`tableShots: ${m.text()}`); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { if (s) localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); else localStorage.clear(); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`${base}?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  console.log(`tableShots: table built in ${await page.evaluate(() => window.__table.builtMs)} ms`);
  return page;
}
const shot = async (page, name) => { await page.screenshot({ path: join(out, name) }); console.log(`tableShots: ${name}`); };
const settle = page => page.waitForTimeout(1500);

try {
  if (what.includes('stills')) {
    const page = await open(SEEDED);
    await page.waitForTimeout(2500);
    await shot(page, `table-overview-${W}.png`);
    await page.click('[data-mission="geisa-4"]', { force: true });
    await settle(page);
    await shot(page, `table-mission-${W}.png`);
    await page.keyboard.press('Escape');
    await settle(page);
    await page.click('[data-offer="pig"]', { force: true });
    await page.waitForTimeout(250);
    await shot(page, `table-bought-${W}.png`);
    const h = await page.evaluate(async () => { const q = await window.__table.dive('geisa-4'); return q && { camera: q.camera, fov: q.fov, frame: q.lastFrame ? [q.lastFrame.width, q.lastFrame.height] : null }; });
    await page.waitForTimeout(200);
    await shot(page, `table-dive-end-${W}.png`);
    console.log(`tableShots: hand-over camera ${JSON.stringify(h?.camera)} fov ${h?.fov} last frame ${JSON.stringify(h?.frame)}`);
    await page.close();
    const fresh = await open(null);
    await fresh.waitForTimeout(2500);
    await shot(fresh, `table-new-game-${W}.png`);
    await fresh.close();
  }
  if (what.includes('motion')) {
    const page = await open(SEEDED);
    await page.waitForTimeout(1500);
    let k = 0;
    const grab = async n => { for (let i = 0; i < n; i++) { await page.screenshot({ path: join(out, `table-motion-${String(++k).padStart(2, '0')}.png`) }); await page.waitForTimeout(90); } };
    await grab(8);
    await page.click('[data-mission="geisa-4"]', { force: true });
    await grab(12);
    const dive = page.evaluate(() => window.__table.dive('geisa-4'));
    await grab(16);
    await dive;
    console.log(`tableShots: ${k} motion frames`);
    await page.close();
  }
  if (what.includes('lamp')) {
    // The start lamp: dark while the picked mission's world is built (3 s here), blinking with a press kept, lit; the
    // dive starting by itself once the world is ready.
    const page = await open(SEEDED, 'slowworld=3');
    await page.click('[data-mission="geisa-4"]', { force: true });
    await settle(page);
    const lampOf = () => page.evaluate(() => window.__table.lamp);
    console.log(`tableShots: lamp after the pick: ${await lampOf()}`);
    await shot(page, `table-lamp-dark-${W}.png`);
    await page.evaluate(() => window.__table.start('geisa-4'));
    await page.waitForTimeout(150);
    console.log(`tableShots: lamp with the press kept: ${await lampOf()}`);
    await shot(page, `table-lamp-kept-${W}.png`);
    await page.waitForURL(/mission=geisa-4/, { timeout: 15000 });
    console.log('tableShots: the kept press dived and started geisa-4 once its world was ready');
    await page.close();
    const lit = await open(SEEDED, 'slowworld=1');
    await lit.click('[data-mission="geisa-4"]', { force: true });
    await lit.waitForTimeout(2500);
    console.log(`tableShots: lamp once ready: ${await lit.evaluate(() => window.__table.lamp)}`);
    await shot(lit, `table-lamp-lit-${W}.png`);
    await lit.close();
  }
  if (what.includes('build')) {
    // The world's build shown on the table: Start pressed as soon as the table shows, at the first rung given, then a
    // frame every BUILD_EVERY s (5) into build/ until the dive, with how far the build is, the sweep and the lamp.
    mkdirSync(join(out, 'build'), { recursive: true });
    const every = Number(process.env.BUILD_EVERY ?? 5) * 1000, page = await open(SEEDED, `rung=${rungs[0]}`), t0 = Date.now();
    await page.evaluate(() => window.__table.start('geisa-1'));
    // (The one-page game keeps its address through the dive: stopped a few frames after the world is laid in.)
    for (let k = 0, after = 0; ; k++) {
      const s = await page.evaluate(() => ({ toward: window.__table?.toward, swept: window.__table?.swept, lamp: window.__table?.lamp, laid: window.__table?.laid })).catch(() => null);
      if (!s || s.lamp === undefined || (s.laid === 'world' && ++after > 6)) { console.log(`tableShots: build: stopped at ${((Date.now() - t0) / 1000).toFixed(0)} s`); break; }
      const name = `build-${String(k).padStart(3, '0')}.png`;
      await page.screenshot({ path: join(out, 'build', name) }).catch(() => {});
      console.log(`tableShots: build ${((Date.now() - t0) / 1000).toFixed(0)} s: toward ${s.toward?.toFixed(3)} swept ${s.swept?.toFixed(3)} lamp ${s.lamp} laid ${s.laid} -> ${name}`);
      if (Date.now() - t0 > 400000) break;
      await page.waitForTimeout(every);
    }
    await page.close();
  }
  if (what.includes('roomrungs')) {
    // The room's view at each rung given, every chapter's table in it (Lübeck open), its frame time: the GPU waited for.
    const won = { won: true, stars: [true, true, true], bestKills: 1500 };
    const save = { version: 1, currency: 900, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-1': won, 'geisa-2': won, 'geisa-3': won, 'geisa-4': won } };
    for (const r of rungs) {
      const page = await open(save, `rung=${r}&timing=1&noWorld`);
      await page.evaluate(() => window.__table.room());
      await page.waitForTimeout(3500);
      await page.evaluate(() => window.__table.frames(30));
      const m = await page.evaluate(() => window.__table.frames(150));
      console.log(`tableShots: room view, rung ${r} at ${W}x${H}: ${m.cpuMs.toFixed(2)} ms a frame, worst ${m.worstMs.toFixed(2)} (GPU waited), GPU ${m.gpuMs?.toFixed(2) ?? '-'} ms`);
      await page.close();
    }
  }
  if (what.includes('tour')) {
    // The lead's sequence: the room's view, Lübeck clicked, the camera's arrival, Start, the varnish's sweep, the dive; a
    // frame every 200 ms into tour/ (Lübeck open: every Geisa mission won with its three stars).
    mkdirSync(join(out, 'tour'), { recursive: true });
    const won = { won: true, stars: [true, true, true], bestKills: 1500 };
    const save = { version: 1, currency: 900, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-1': won, 'geisa-2': won, 'geisa-3': won, 'geisa-4': won } };
    const page = await open(save, `rung=${rungs[0]}`);
    // (Begun at Geisa's table, so Lübeck is a table switched to.)
    await page.evaluate(() => window.__table.seat(0));
    await page.waitForTimeout(3000);
    const t0 = Date.now();
    let k = 0, laidAt = 0;
    const grab = async label => {
      const s = await page.evaluate(() => ({ view: window.__table?.view, toward: window.__table?.toward, swept: window.__table?.swept, lamp: window.__table?.lamp, laid: window.__table?.laid })).catch(() => null);
      const name = `tour-${String(k++).padStart(3, '0')}.png`, at = Date.now();
      await page.screenshot({ path: join(out, 'tour', name) }).catch(() => {});
      console.log(`tableShots: tour ${((at - t0) / 1000).toFixed(1)} s ${label}: view ${s?.view} toward ${s?.toward?.toFixed(3)} swept ${s?.swept?.toFixed(3)} lamp ${s?.lamp} laid ${s?.laid} -> ${name}`);
      await page.waitForTimeout(Math.max(0, 200 - (Date.now() - at)));
      return s;
    };
    await page.evaluate(() => window.__table.room());
    for (let n = 0; n < 15; n++) await grab('to the room');
    await page.evaluate(() => window.__table.seat(1));
    for (let n = 0; n < 15; n++) await grab('to Lübeck');
    await page.keyboard.press('Enter');
    for (;;) {
      const s = await grab('started');
      if (s?.laid === 'world' && !laidAt) laidAt = Date.now();
      if ((laidAt && Date.now() - laidAt > 3000) || Date.now() - t0 > 300000 || !s) break;
    }
    await page.close();
  }
  if (what.includes('rungs')) {
    for (const r of rungs) {
      const page = await open(SEEDED, `rung=${r}&timing=1`);
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.__table.frames(30));
      const m = await page.evaluate(() => window.__table.frames(300));
      console.log(`tableShots: rung ${r} at ${W}x${H}: ${m.cpuMs.toFixed(2)} ms a frame, worst ${m.worstMs.toFixed(2)} (GPU waited), GPU ${m.gpuMs?.toFixed(2) ?? '-'} ms`);
      await page.close();
    }
  }
  if (what.includes('room')) {
    // The map room: the clock held and stepped (an even motion whatever the screenshots cost), frames into room/.
    mkdirSync(join(out, 'room'), { recursive: true });
    const page = await open(SEEDED);
    await page.waitForTimeout(3000);
    let k = 0, t = 20;
    await page.evaluate(sec => window.__table.at(sec), t);
    const step = async (seconds, still, fps = 12) => {
      for (let n = Math.round(seconds * fps); n > 0; n--) {
        t += 1 / fps;
        await page.evaluate(async sec => { window.__table.at(sec); await window.__table.frames(1); }, t);
        if (fps >= 10) await page.screenshot({ path: join(out, 'room', `room-${String(++k).padStart(3, '0')}.png`) });
      }
      if (still) await shot(page, `${still}-${W}.png`);
    };
    await step(0.6, 'room-table');
    await page.evaluate(() => window.__table.room());
    await step(2.6, 'room-room');
    await page.evaluate(() => window.__table.seat(1));
    await step(2.4, 'room-locked');
    await page.evaluate(() => window.__table.room());
    await step(2.3);
    await page.evaluate(() => window.__table.unlock(1));
    await step(2.0 + 3.6 + 0.4, 'room-unlocked');
    await page.evaluate(() => window.__table.room());
    await step(2.2);
    await page.click('[data-chapter="1"]', { force: true });
    await step(3.0, 'room-luebeck');
    // The room from Lübeck's seat: Geisa's a far table now (its hills, where Lübeck's bay is flat).
    await page.evaluate(() => window.__table.room());
    await step(2.6, 'room-from-luebeck');
    console.log(`tableShots: ${k} room frames; view ${await page.evaluate(() => window.__table.view)}`);
    // The room's frame times, the far tables built (the GPU waited for each frame).
    await page.evaluate(() => window.__table.at(null));
    await page.evaluate(() => window.__table.room());
    await page.waitForTimeout(2500);
    const m = await page.evaluate(() => window.__table.frames(300));
    console.log(`tableShots: the room's view at ${W}x${H}: ${m.cpuMs.toFixed(2)} ms a frame, worst ${m.worstMs.toFixed(2)} (GPU waited)`);
    await page.close();
  }
  if (what.includes('pace')) {
    // The page's own pace (Rendering's way: vsync and the frame-rate limit off, nothing waited for; each frame's time
    // from the last drawn one): 8 s over the table, 8 s in the room.
    const page = await open(SEEDED, `rung=${rungs[0]}`);
    await page.waitForTimeout(3000);
    const stats = a => { const s = [...a].sort((x, y) => x - y), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return `${s.length} frames, median ${q(0.5).toFixed(2)} ms, p95 ${q(0.95).toFixed(2)}, worst ${s[s.length - 1].toFixed(2)}, over 16.6: ${s.filter(x => x > 16.6).length}`; };
    await page.evaluate(() => window.__table.paces());
    await page.waitForTimeout(8000);
    console.log(`tableShots: pace over the table (rung ${rungs[0]}, ${W}x${H}): ${stats(await page.evaluate(() => window.__table.paces()))}`);
    await page.evaluate(() => window.__table.room());
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.__table.paces());
    await page.waitForTimeout(8000);
    console.log(`tableShots: pace in the room (rung ${rungs[0]}, ${W}x${H}): ${stats(await page.evaluate(() => window.__table.paces()))}`);
    await page.close();
  }
  if (what.includes('prepare')) {
    // The table rebuilt behind the result (TableScreen.prepare): its time, the page's longest frame gap meanwhile, and
    // the open() after it, three times.
    const page = await open(SEEDED, `rung=${rungs[0]}`);
    await page.waitForTimeout(1500);
    for (let k = 1; k <= 3; k++) {
      const r = await page.evaluate(() => window.__table.prepareTrip('geisa-4'));
      console.log(`tableShots: prepare ${k}: ${r.prepareMs} ms in ${r.frames} frames, longest gap ${r.worstGap} ms (${r.over25} over 25 ms); open ${r.openMs} ms`);
      await page.waitForTimeout(2500);
    }
    await page.close();
  }
  if (what.includes('profile')) {
    // The rebuild behind the result and the open() after it (prepareTrip) under the CPU profiler: every piece of work
    // the page ran in one go for over 8 ms (the frame's share), with the functions that took it, to slice them.
    const page = await open(SEEDED, `rung=${rungs[0]}${process.env.PROFILE_Q ? `&${process.env.PROFILE_Q}` : ''}`);
    await page.waitForTimeout(1500);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
    // (PROFILE_N rebuilds in a row (1): an occasional long piece shows only on some; the pieces over PROFILE_MS (8) told.)
    const trips = Number(process.env.PROFILE_N ?? 1), least = Number(process.env.PROFILE_MS ?? 8);
    for (let n = 0; n < trips; n++) {
    await cdp.send('Profiler.start');
    const r = await page.evaluate(() => window.__table.prepareTrip('geisa-4'));
    const { profile } = await cdp.send('Profiler.stop');
    console.log(`tableShots: profiled prepare ${r.prepareMs} ms, longest gap ${r.worstGap} ms (${r.over25} over 25 ms); open ${r.openMs} ms`);
    const byId = new Map(profile.nodes.map(n => [n.id, n]));
    const parent = new Map(profile.nodes.flatMap(n => (n.children ?? []).map(c => [c, n.id])));
    // (The page waiting: idle, or the browser's own work between tasks; the garbage collector counts as the page's.)
    const idle = new Set(profile.nodes.filter(n => ['(idle)', '(program)'].includes(n.callFrame.functionName)).map(n => n.id));
    /** A sample's place: its own function, and the first of its callers in src/ (the code to slice). */
    const where = id => {
      const own = byId.get(id).callFrame;
      let q = id, mine = null;
      while (q !== undefined && !mine) { const f = byId.get(q).callFrame; if (/\/src\//.test(f.url)) mine = `${f.functionName || '(anon)'} ${f.url.replace(/.*\/src\//, 'src/')}:${f.lineNumber + 1}`; q = parent.get(q); }
      return { own: `${own.functionName || '(anon)'} ${own.url.replace(/.*\/(node_modules|src)\//, '$1/')}:${own.lineNumber + 1}`, mine: mine ?? '(outside src)' };
    };
    let t = profile.startTime, run = null;
    const runs = [];
    profile.samples.forEach((id, k) => {
      t += profile.timeDeltas[k];
      if (idle.has(id)) { if (run) { runs.push(run); run = null; } return; }
      run ??= { start: t, end: t, mine: new Map(), own: new Map() };
      const w = where(id), dt = profile.timeDeltas[k + 1] ?? 0;
      run.end = t; run.mine.set(w.mine, (run.mine.get(w.mine) ?? 0) + dt); run.own.set(w.own, (run.own.get(w.own) ?? 0) + dt);
    });
    if (run) runs.push(run);
    const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${(us / 1000).toFixed(1)} ms ${k}`).join('\n      ');
    for (const q of runs.filter(q => q.end - q.start > least * 1000)) console.log(`tableShots: ${((q.end - q.start) / 1000).toFixed(1)} ms at +${((q.start - profile.startTime) / 1000).toFixed(0)} ms\n    in src:\n      ${top(q.mine, 5)}\n    own:\n      ${top(q.own, 4)}`);
    }
    await page.close();
  }
  if (what.includes('trip')) {
    // Three trips to the battle and back on one page (the battle left out): the way back's time, and whether the
    // renderer's geometries and textures, or the JS heap, grow from trip to trip (at the first rung given).
    const page = await open(SEEDED, `rung=${rungs[0]}`);
    await page.waitForTimeout(1500);
    for (let k = 1; k <= 3; k++) {
      const r = await page.evaluate(async () => { const q = await window.__table.trip('geisa-4'); await new Promise(f => setTimeout(f, 2500)); window.gc?.(); return { ...q, heapMb: Math.round(performance.memory.usedJSHeapSize / 1e6) }; });
      console.log(`tableShots: trip ${k}: back in ${r.backMs} ms; ${r.geometries} geometries, ${r.textures} textures, heap ${r.heapMb} MB`);
      if (k === 1) { await page.waitForTimeout(700); await shot(page, `table-way-back-${W}.png`); }
      await page.waitForTimeout(2500);
    }
    await shot(page, `table-after-trips-${W}.png`);
    await page.close();
  }
  if (what.includes('trees')) {
    // (Made-up trees for every unit, two nodes a path (the owner's correction of 2026-11-30); names are placeholders.)
    const N = (id, price, sign, fielding) => ({ id, price, sign, ...(fielding ? { fielding } : {}) });
    const tree = (asset, std, a, b) => ({ asset, standard: N(`${asset}-${std}`, 400, 'rounds'), paths: [
      { id: 'a', mark: `${asset}-a`, nodes: [N(`${asset}-${a[0]}`, 450, 'faster', 50), N(`${asset}-${a[1]}`, 900, 'dense')] },
      { id: 'b', mark: `${asset}-b`, nodes: [N(`${asset}-${b[0]}`, 600, 'rounds', 50), N(`${asset}-${b[1]}`, 1200, 'armour')] }] });
    const TREES = [
      tree('hog', 'third-pass', ['long-run', 'rockets'], ['fourth-pass', 'flares']), tree('viper', 'tanks', ['low-level', 'two-bursts'], ['third-run', 'snakeye']),
      tree('pig', 'radar', ['terrain', 'night'], ['big-load', 'chaff']), tree('buff', 'cells', ['long-line', 'dense'], ['wide', 'jammer']),
      tree('weasel', 'seeker', ['quick', 'second'], ['decoy', 'armour']), tree('cobra', 'rotor', ['pop-up', 'rockets'], ['gun', 'armour']),
      tree('light', 'crew', ['rate', 'range'], ['shell', 'dig-in']), tree('heavy', 'crew', ['rate', 'range'], ['shell', 'dig-in']),
      tree('c130', 'ramp', ['two-drops', 'low'], ['flares', 'armour'])];
    const mid = (path, depth) => ({ standard: true, path, depth });
    // (Every stand bought, so each one's unit has its tree to grow; the trees mid-way.)
    const trees = { hog: mid('a', 1), viper: mid('b', 1), pig: { standard: true, path: null, depth: 0 }, buff: mid('a', 1), weasel: mid('b', 2), cobra: { standard: false, path: null, depth: 0 }, light: mid('a', 1), heavy: mid('b', 1), c130: { standard: true, path: null, depth: 0 } };
    const unlocked = [...SEEDED.unlocked, 'pig', 'cobra', 'stand-7', 'weasel', 'buff', 'c130', 'hog-rounds', 'second-hog'];
    // [name, the stand pressed (null: none, the frames' baseline), the lens picked]
    const cases = [['none', null, null], ['viper', 'viper', null], ['hog', 'hog-rounds', 'a:1'], ['hog-end', 'second-hog', null]];
    for (const [name, stand, pick] of cases.filter(c => !process.env.TREE_ONLY || process.env.TREE_ONLY.split(',').includes(c[0]))) {
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      page.on('pageerror', e => console.error(`tableShots: page error: ${e}`));
      page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`tableShots: ${m.text()}`); });
      await page.addInitScript(([save, t]) => { window.__strikeTrees = t; localStorage.setItem('strikedefender.progress.v1', JSON.stringify(save)); }, [{ ...SEEDED, unlocked, currency: 1650, trees }, TREES]);
      await page.goto(base, { waitUntil: 'load', timeout: 180000 });
      await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
      await page.waitForTimeout(2500);
      // (The baseline pressed too, beside everything, as the others are.)
      if (stand) await page.click(`[data-offer="${stand}"]`, { force: true }); else await page.mouse.click(W * 0.5, H * 0.95);
      if (pick) { await page.waitForTimeout(500); await page.click(`[data-lens="${pick}"]`, { force: true }); }
      await page.waitForTimeout(1200);
      if (stand) await shot(page, `tree-${name}-${W}x${H}.png`);
      if (stand) console.log(`tableShots: tree ${name} focus ${JSON.stringify(await page.evaluate(() => window.__table.focus?.map(v => +v.toFixed(3))))}`);
      const f = await page.evaluate(() => window.__table.frames(300));
      console.log(`tableShots: tree ${name}: cpu ${f.cpuMs.toFixed(2)} ms, worst ${f.worstMs.toFixed(2)} ms, gpu ${f.gpuMs?.toFixed(2) ?? '-'} ms`);
      if (pick) {
        // The second press buys: the lens ticks, the funds count down.
        await page.click(`[data-lens="${pick}"]`, { force: true });
        await page.waitForTimeout(800);
        await shot(page, `tree-${name}-bought-${W}x${H}.png`);
      }
      if (stand) {
        // A press on the same stand drops the tree back into its model.
        await page.click(`[data-offer="${stand}"]`, { force: true });
        await page.waitForTimeout(500);
        await shot(page, `tree-${name}-dropped-${W}x${H}.png`);
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
