// Houses brought down in a real battle, pictured and measured (in the strike video game; src/render/destruction): the
// look's one file (tools/lookGame.mjs), headless on the GPU, the mission's battle started by its address, then blows by the rules' own hurtBuildings (window.__strike.bringDown) on the houses nearest the
// patch's middle: the first struck in its middle (the blast), the second from the street beside it (the street hit).
// Shots from close and from the battle's height at each time in AT (s after the blows), and the frames' times standing
// and while they fall.
//
//   node tools/collapseShots.mjs <look file> <out folder> [query, rung=0] [mission, geisa-1]
//   TABLE=1: in by the chapter's table (picked, the world built behind it, started), not the mission's address.
//   MEASURE=1: no sequence, but the frames' times over MEASURE_MS (12 s) standing, then as long from the blows.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file, out, query = 'rung=0', mission = 'geisa-1'] = process.argv.slice(2);
if (!file || !out) throw new Error('collapseShots: node tools/collapseShots.mjs <look file> <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const AT = (process.env.AT ?? '0,1,2,4,8,15').split(',').map(Number);
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { query, mission, struck: [], frames: {}, errors: [] };
let code = 0;
try {
  const [VW, VH] = (process.env.VIEW ?? '1920x1080').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`collapseShots: page error: ${e}`); code = 1; });
  if (process.env.ALL_CONSOLE) page.on('console', m => console.log(`collapseShots: [${m.type()}] ${m.text().slice(0, 300)}`));
  page.on('console', m => { if ((m.type() === 'error' || /collapses did not load/.test(m.text())) && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`collapseShots: ${m.text().slice(0, 400)}`); code = 1; } });
  if (process.env.TABLE) {
    // (TABLE=1: the game's own way in, as smoke:owner takes it: the chapter's table, the first mission's world built
    // behind it and laid in, its warm-up behind the table given time, then Start.)
    await page.goto(`${pathToFileURL(resolve(file)).href}?${query}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.__tableLaidAt !== undefined, null, { timeout: 300000, polling: 250 });
    report.world = await page.evaluate(() => ({ built: Number(document.body.dataset.worldMs), laid: Math.round(window.__tableLaidAt - window.__tableShownAt) }));
    await page.waitForTimeout(Number(process.env.TABLE_MS ?? 15000));
    await page.click('[data-smoke="start"]');
  } else await page.goto(`${pathToFileURL(resolve(file)).href}?${query}&mission=${mission}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 420000 });
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const at = []; const tick = () => { const n = performance.now(); g.push(n - last); at.push([+(n - last).toFixed(1), Math.round(n - t0)]); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ frames: g.length, median: +g[Math.floor(g.length / 2)].toFixed(1), p99: +g[Math.floor(g.length * 0.99)].toFixed(1), over: g.filter(v => v > 16.6).length, worst: at.sort((a, b) => b[0] - a[0]).slice(0, 6) }); } }; requestAnimationFrame(tick); }), ms);
  // (The battle's opening, where the bakes load and the warm-up plays.)
  if (process.env.MEASURE) report.frames.opening = await paces(5000);
  // The houses nearest the patch's middle (PLACE=x,y overrides it).
  const [mx, my] = (process.env.PLACE ?? '').split(',').map(Number);
  const near = await page.evaluate(([x, y]) => { const c = window.__strike.cameraNow().at; return window.__strike.buildingsNear(Number.isFinite(x) ? x : c.x, Number.isFinite(y) ? y : c.y, 12); }, [mx, my]);
  const [first, second] = [near[0], near.find(b => Math.hypot(b.x - near[0].x, b.y - near[0].y) > 25) ?? near[1]];
  const look = (b, el, dist) => page.evaluate(c => window.__strike.lookFrom(c), { at: { x: b.x, y: b.y }, az: 0.6, el, dist });
  await look(first, Number(process.env.CLOSE_EL ?? 0.7), Number(process.env.CLOSE_DIST ?? 80));
  await page.mouse.move(VW - 4, 4);
  await page.waitForTimeout(3000);
  // (WAIT_COMPILED=1: the blows only once the collapses' pipelines are built, as behind a battle's opening.)
  if (process.env.WAIT_COMPILED) { const t = Date.now(); await new Promise(done => { const on = m => { if (/pipelines compiled/.test(m.text())) { page.off('console', on); done(); } }; page.on('console', on); setTimeout(done, 120000); }); report.waitedForCompile = Date.now() - t; }
  if (process.env.MEASURE) report.frames.standing = await paces(Number(process.env.MEASURE_MS ?? 12000));
  // The blast: in the first house's middle; the street hit: 4 m beyond the second's reach, south of it.
  const off = second.reach + 4;
  // (TRACE=1: a Chrome trace of the 1.5 s from the blows, for the long frames' causes.)
  if (process.env.TRACE) await browser.startTracing(page, { path: join(out, 'trace.json'), categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute', 'disabled-by-default-v8.cpu_profiler', 'gpu', 'disabled-by-default-devtools.timeline.frame'] });
  report.struck.push({ blast: await page.evaluate(b => window.__strike.bringDown(b.x, b.y, 1), first), at: first });
  report.struck.push({ street: await page.evaluate(([b, d]) => window.__strike.bringDown(b.x, b.y - d, 4.5), [second, off]), at: second });
  if (process.env.TRACE) { await page.waitForTimeout(1500); await browser.stopTracing(); }
  // (SECOND=1: 3 s on, a second big building brought down, its frames timed apart: whether its first draw costs again.)
  if (process.env.SECOND) {
    const big = (await page.evaluate(([x, y]) => window.__strike.buildingsNear(x, y, 40), [first.x, first.y])).find(b => b.reach > 12 && Math.hypot(b.x - first.x, b.y - first.y) > 40);
    report.frames.firstFall = await paces(3000);
    if (process.env.TRACE2) await browser.startTracing(page, { path: join(out, 'trace2.json'), categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute', 'disabled-by-default-v8.cpu_profiler', 'gpu'] });
    report.struck.push({ second: await page.evaluate(b => window.__strike.bringDown(b.x, b.y, 1), big), at: big });
    if (process.env.TRACE2) { await page.waitForTimeout(600); await browser.stopTracing(); }
  }
  // (From the blows on, as long as standing was measured: the fall, its dust, its first use of everything.)
  if (process.env.MEASURE) report.frames.falling = await paces(Number(process.env.MEASURE_MS ?? 12000));
  // (PROBE=1: what the collapses' group holds two seconds after the blows.)
  if (process.env.PROBE) { await page.waitForTimeout(2000); console.log(`collapseShots: probe ${JSON.stringify(await page.evaluate(() => { const out = []; window.__collapses?.traverse(o => { if (o.isMesh) { const p = o.geometry.getAttribute('position'); out.push({ name: o.name, visible: o.visible, culled: o.frustumCulled, count: p?.count, first: p ? [p.getX(0), p.getY(0), p.getZ(0)].map(Math.round) : null, mat: o.material?.type, skinned: !!o.isSkinnedMesh }); } }); return out.filter((q, k) => k < 12 || q.name === 'rubble ground'); }))}`); }
  const t0 = Date.now();
  for (const t of process.env.MEASURE ? [] : AT) {
    await page.waitForTimeout(Math.max(0, t0 + t * 1000 - Date.now()));
    await page.screenshot({ path: join(out, `close-${t}s.png`) });
  }
  report.fallen = await page.evaluate(() => window.__strike.fallen());
  await look({ x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }, 0.85, 450);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(out, 'battle-after.png') });
  await look(second, Number(process.env.CLOSE_EL ?? 0.7), Number(process.env.CLOSE_DIST ?? 80));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, 'street-hit-after.png') });
  console.log(`collapseShots: ${JSON.stringify(report)}`);
} catch (e) { console.error(`collapseShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
process.exit(code);
