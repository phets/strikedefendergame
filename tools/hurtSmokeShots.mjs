// A hurt enemy column's smoke pictured in the game (a video game; src/render/units/hurtSmoke.ts): the look's page served
// by vite (closed at the end), headless on the GPU, a save with Geisa done; the mission's battle run until a column is
// on its road, then its first vehicles left 100 %, 60 % (smoking) and 20 % (burning) of their hit points, the camera
// brought over them close and far, a shot of each with a 2× crop round them, and the frames' times while it runs.
//
//   node tools/hurtSmokeShots.mjs <out folder> [query, rung=4] [mission, luebeck-1]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createServer } from 'vite';

const out = process.argv[2], query = process.argv[3] ?? 'rung=4', mission = process.argv[4] ?? 'luebeck-1';
if (!out) throw new Error('hurtSmokeShots: node tools/hurtSmokeShots.mjs <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4'].map(id => [id, won])) };
const report = { query, shots: {}, errors: [] };
const SHARES = (process.env.SHARES ?? '0.6,0.2,0.6,0.2').split(',').map(Number);
let code = 0;
try {
  const [VW, VH] = (process.env.VIEW ?? '1366x768').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`hurtSmokeShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`hurtSmokeShots: ${m.text().slice(0, 400)}`); } });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.evaluate(m => window.__table.pick(m), mission);
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
  await page.evaluate(m => window.__table.start(m), mission);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  await page.waitForFunction(() => !!window.__strike.leadIn(0), null, { timeout: 420000, polling: 500 });
  await page.waitForTimeout(Number(process.env.RUN_MS ?? 40000));
  const places = await page.evaluate(sh => window.__strike.hurtVehicles(sh), SHARES);
  console.log(`hurtSmokeShots: hurt ${JSON.stringify(places)}`);
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const tick = () => { const n = performance.now(); g.push(n - last); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ mean: +(g.reduce((a, b) => a + b, 0) / g.length).toFixed(1), p99: +g[Math.floor(g.length * 0.99)].toFixed(1), worst: +g[g.length - 1].toFixed(1) }); } }; requestAnimationFrame(tick); }), ms);
  // (AIM=k: the camera over the k-th hurt vehicle's place when hurt (a wreck stands still), else over the road just behind
  // the lead, where the hurt vehicles drive.)
  const aim = process.env.AIM ? places[Number(process.env.AIM)] ?? null : null;
  for (const [name, dist] of [['close', Number(process.env.CLOSE ?? 200)], ['far', Number(process.env.FAR ?? 700)]]) {
    // (The camera over the hurt vehicles' middle, where they are now: the battle runs on, so it is brought again each time.)
    await page.evaluate(([d, at]) => { const v = at ?? window.__strike.leadIn(-2); if (v) window.__strike.lookAtPoint(v.x, v.y, d); }, [dist, aim]);
    await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 5000));
    await page.evaluate(([d, at]) => { const v = at ?? window.__strike.leadIn(-2); if (v) window.__strike.lookAtPoint(v.x, v.y, d); }, [dist, aim]);
    // (LOW=1: the camera tilted to its lowest, the smoke against the far ground and sky: the right button's drag.)
    if (process.env.LOW) { await page.mouse.move(VW / 2, VH / 2); await page.mouse.down({ button: 'right' }); await page.mouse.move(VW / 2, VH * 0.05, { steps: 10 }); await page.mouse.up({ button: 'right' }); await page.mouse.move(8, VH - 8); }
    await page.waitForTimeout(400);
    report.shots[name] = await paces(2000);
    console.log(`hurtSmokeShots: ${name} ${JSON.stringify(report.shots[name])}`);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const w = Math.round(VW / 3), h = Math.round(VH / 3);
    await sharp(join(out, `${name}.png`)).extract({ left: Math.round(VW / 2 - w / 2), top: Math.round(VH / 2 - h / 2), width: w, height: h }).resize(w * 2, h * 2, { kernel: 'lanczos3' }).toFile(join(out, `${name}-crop.png`));
  }
} catch (e) { console.error(`hurtSmokeShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
