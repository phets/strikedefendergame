// The sand table after a battle (a video game; the owner's reports of 2026-11-28: back at the table, the world laid on it
// spilt past the model's edges, and two thirds of Lübeck's table turned dark at lay-in): the look's page served by vite
// (closed at the end), headless on the GPU, a save with Geisa done and Lübeck's first mission won; Lübeck 1 played to its
// result at the top speed, the war room, Lübeck 2 picked on the same place. The table with the world laid in is pictured
// before the battle and after the return, from the same camera: the strip along the frame's front edge (EDGE, where the
// world spilt) must be the same (a mean difference over TABLE_DIFF of 255 fails; the whole picture's is printed, the toy
// aircraft turning in it); then Lübeck 2's battle, its camera tilted to the horizon (the sky pictured).
//
//   node tools/tableReturn.mjs <out folder> [query, rung=4] [mission, luebeck-1] [next, luebeck-2]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createServer } from 'vite';

/** The largest mean difference allowed between the table before the battle and after the return, of 255 per channel. */
const TABLE_DIFF = 4;
/** The strip along the frame's front edge in the table's picture at 1280 x 720, px. */
const EDGE = { left: 0, top: 420, width: 720, height: 120 };
const out = process.argv[2], query = process.argv[3] ?? 'rung=4', mission = process.argv[4] ?? 'luebeck-1', next = process.argv[5] ?? 'luebeck-2';
if (!out) throw new Error('tableReturn: node tools/tableReturn.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4', 'luebeck-1', 'luebeck-2'].map(id => [id, won])) };
const fails = [];
/** The mean difference of two pictures, of 255 per channel. */
async function differenceOf(a, b, region) {
  const [x, y] = await Promise.all([a, b].map(f => (region ? sharp(f).extract(region) : sharp(f)).removeAlpha().raw().toBuffer()));
  let sum = 0;
  for (let k = 0; k < x.length; k++) sum += Math.abs(x[k] - y[k]);
  return sum / x.length;
}
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => fails.push(`page error: ${e}`));
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  /** Mission `id` picked and its world laid into the table; the table pictured as `name`. */
  const laid = async (id, name) => {
    await page.evaluate(m => window.__table.pick(m), id);
    await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
    await page.waitForTimeout(1500);
    const file = join(out, `${name}.png`);
    await page.screenshot({ path: file });
    return file;
  };
  /** Mission `id` started and running; its camera tilted to the horizon and the battle pictured as `name`. */
  const play = async (id, name) => {
    await page.evaluate(m => window.__table.start(m), id);
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 180000 });
    await page.waitForTimeout(2500);
    await page.keyboard.press('Space');
    await page.mouse.move(640, 600); await page.mouse.down({ button: 'right' }); await page.mouse.move(640, 100, { steps: 20 }); await page.mouse.up({ button: 'right' });
    for (let k = 0; k < 6; k++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(80); }
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, `${name}.png`) });
    await page.keyboard.press('Space');
  };
  const before = await laid(mission, 'table-before');
  await play(mission, 'battle-1');
  for (let k = 0; k < 4; k++) await page.keyboard.press(']');
  await page.waitForSelector('[data-smoke="result"]', { timeout: 400000 });
  await page.waitForTimeout(1500);
  await page.click('[data-smoke="result"] [data-do="chapter"]');
  await page.waitForFunction(() => !window.__strike && window.__table?.ready, null, { timeout: 60000 });
  // (The table's pull-out from the battle's last camera let finish: its first frames are the battle's view of the world.)
  await page.waitForTimeout(8000);
  // (The same mission picked again first: the table pictured as before the battle, its camera on the same place.)
  const after = await laid(mission, 'table-after');
  const diff = await differenceOf(before, after, EDGE), whole = await differenceOf(before, after);
  console.log(`tableReturn: the frame's front edge after the return differs by ${diff.toFixed(2)} of 255 from before the battle (at most ${TABLE_DIFF}); the whole picture by ${whole.toFixed(2)}`);
  if (diff > TABLE_DIFF) fails.push(`the frame's front edge after the return is not as before the battle (${diff.toFixed(2)} of 255)`);
  await laid(next, 'table-next');
  await play(next, 'battle-2');
} finally {
  await browser.close();
  await server.close();
}
for (const f of fails) console.error(`tableReturn: ${f}`);
process.exit(fails.length ? 1 : 0);
