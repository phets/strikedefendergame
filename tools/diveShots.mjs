// The dive from the sand table into the battle, a frame every 100 ms (a video game; the table–battle match mock, for the
// lead's review): the look's page served by vite (closed at the end), headless on the GPU, a new game; mission <id>
// picked and its world built behind the table, the table's time held while each step is pictured and measured (five
// frames each, the GPU waited for: the step's cost), then the battle's first frames after the hand-over.
//
//   node tools/diveShots.mjs <out folder> [mission, geisa-1] [query, e.g. mood=model&rung=6] [W x H]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const out = process.argv[2], id = process.argv[3] ?? 'geisa-1', query = process.argv[4] ?? 'mood=model';
const [W, H] = (process.argv[5] ?? '1280x720').split('x').map(Number);
if (!out) throw new Error('diveShots: node tools/diveShots.mjs <out folder> [mission] [query] [WxH]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 5393, strictPort: false, host: '127.0.0.1' } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const report = { query, steps: [], table: null, battle: null, errors: [] };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`diveShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text()); console.error(`diveShots: ${m.text()}`); } });
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); sessionStorage.setItem('seeded', '1'); } });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.evaluate(m => window.__table.pick(m), id);
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 500 });
  // (The world laid in and its shaders built for the table's pass.)
  await page.waitForTimeout(4000);
  report.model = await page.evaluate(() => window.__table.model?.());
  console.log(`diveShots: model ${JSON.stringify(report.model)}`);
  writeFileSync(join(out, 'model.json'), JSON.stringify(report.model));
  report.table = await page.evaluate(() => window.__table.frames(30));
  await page.screenshot({ path: join(out, 'table.png') });
  console.log(`diveShots: the table with the world, ${JSON.stringify(report.table)}`);
  if (process.env.DIVE_STILL) throw new Error('DIVE_STILL: the table only');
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
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
