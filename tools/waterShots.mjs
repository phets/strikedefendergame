// The water look study's pictures and frame costs (a video game; src/render/ground/waterLook.ts): the look's page served
// by vite (closed at the end), headless on the GPU, a save with Geisa done; for each look asked (`?water=N`, 0 today's)
// the Lübeck harbour (luebeck-1) and the Ulster at Geisa (geisa-1) at fixed cameras: the battle's own view and close
// ones. At each, a shot (<out>/<look>-<view>.webp) and the frames' GPU time (`?gputime`: the passes' timestamps
// summed, the median of 90 frames), into <out>/report.json.
//
//   node tools/waterShots.mjs <out folder> [looks, 0,1,2,3,4] [query, rung=0]      VIEW=1920x1080 by default;
//   MISSIONS=luebeck-1 only those missions
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createServer } from 'vite';

const out = process.argv[2], looks = (process.argv[3] ?? '0,1,2,3,4').split(',').map(Number), query = process.argv[4] ?? 'rung=0';
if (!out) throw new Error('waterShots: node tools/waterShots.mjs <out folder> [looks] [query]');
mkdirSync(out, { recursive: true });
/** The fixed cameras by mission: the area's point, turn (rad), tilt (rad) and distance (m). */
const VIEWS = {
  'luebeck-1': {
    battle: { at: { x: 791, y: 2158 }, az: -3.08, el: 0.75, dist: 2000 },
    harbour: { at: { x: 1000, y: 2650 }, az: 0.6, el: 0.45, dist: 380 },
    low: { at: { x: 1150, y: 2950 }, az: 0.8, el: 0.2, dist: 520 },
    // (Low over the water toward a farm on the bank: what screen-space reflections can show, the bank beyond the water.)
    bank: { at: { x: 820, y: 2560 }, az: 3.74, el: 0.12, dist: 450 },
  },
  'geisa-1': {
    river: { at: { x: 924, y: -4278 }, az: 0.3, el: 0.5, dist: 200 },
  },
};
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4'].map(id => [id, won])) };
const reportPath = join(out, 'report.json');
const report = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')) : { query, looks: {}, errors: [] };
let code = 0;
const [VW, VH] = (process.env.VIEW ?? '1920x1080').split('x').map(Number);
try {
  for (const look of looks) for (const [mission, views] of Object.entries(VIEWS).filter(([m]) => !process.env.MISSIONS || process.env.MISSIONS.split(',').includes(m))) {
    const page = await browser.newPage({ viewport: { width: VW, height: VH } });
    page.on('pageerror', e => { report.errors.push(`${look} ${mission}: ${e}`); console.error(`waterShots: page error: ${e}`); code = 1; });
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(`${look} ${mission}: ${m.text().slice(0, 400)}`); console.error(`waterShots: ${m.text().slice(0, 400)}`); } });
    await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
    // (Lübeck through the sand table, as a player comes to it; Geisa, its chapter done in the save, straight from the
    // page's address, as tools/busyMinute.mjs: the table's start was refused for it.)
    const direct = mission.startsWith('geisa');
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?${query}&gputime&water=${look}${direct ? `&mission=${mission}` : ''}`, { waitUntil: 'load', timeout: 180000 });
    if (!direct) {
      await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
      await page.evaluate(m => window.__table.pick(m), mission);
      await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
      await page.evaluate(m => window.__table.start(m), mission);
    }
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    await page.waitForTimeout(6000);
    for (const [name, cam] of Object.entries(views)) {
      await page.evaluate(c => window.__strike.lookFrom(c), cam);
      await page.waitForTimeout(2500);
      await page.evaluate(c => window.__strike.lookFrom(c), cam);
      // (Off the picture: the cursor's own marks.)
      await page.mouse.move(VW - 4, 4);
      await page.waitForTimeout(800);
      const gpu = await page.evaluate(() => new Promise(done => { const g = []; let n = 0; const tick = () => { const v = window.__strike.gpuMs(); if (v !== null && n > 10) g.push(v); if (++n < 100) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done(g.length ? { median: +g[g.length >> 1].toFixed(2), p90: +g[Math.floor(g.length * 0.9)].toFixed(2), n: g.length } : null); } }; requestAnimationFrame(tick); }));
      const png = join(out, `${look}-${name}.png`);
      await page.screenshot({ path: png });
      await sharp(png).webp({ quality: 88 }).toFile(join(out, `${look}-${name}.webp`));
      (report.looks[look] ??= {})[name] = gpu;
      console.log(`waterShots: look ${look} ${name} gpu ${JSON.stringify(gpu)}`);
    }
    await page.close();
  }
} catch (e) { console.error(`waterShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
process.exit(code);
