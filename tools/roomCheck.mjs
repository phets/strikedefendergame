// The map room on a laptop rung (a video game; the owner's report of 2026-11-28 on his laptop, rung 4: the board on
// the back wall covered in a blotchy cell pattern, the active table's terrain and flags speckled: its faces fighting in
// the depth): the look's page served by vite (closed at the end), headless on the GPU, a save with Geisa done; the table
// pictured as it opens, then again a moment later. Fighting faces flicker between two frames of a still camera, so the
// two pictures' mean difference over the back wall's board (BOARD) and over the active table (TABLE) must stay under
// STILL_DIFF of 255; both pictures are kept, with crops of the two places.
//
//   node tools/roomCheck.mjs <out folder> [query, rung=4]
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createServer } from 'vite';

/** The largest mean difference allowed between two pictures of the still room, of 255 per channel. */
const STILL_DIFF = 1;
/** The chapter's board behind the table and the table's model (its flags) in the opening picture at 1280 x 720, px (the
 * depot's turning aircraft left out). */
const BOARD = { left: 985, top: 170, width: 215, height: 155 }, TABLE = { left: 320, top: 190, width: 690, height: 195 };
const out = process.argv[2], query = process.argv[3] ?? 'rung=4';
if (!out) throw new Error('roomCheck: node tools/roomCheck.mjs <out folder> [query]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4'].map(id => [id, won])) };
const fails = [];
/** The mean difference of two pictures in `region`, of 255 per channel. */
async function differenceOf(a, b, region) {
  const [x, y] = await Promise.all([a, b].map(f => sharp(f).extract(region).removeAlpha().raw().toBuffer()));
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
  await page.waitForTimeout(6000);
  const a = join(out, 'room-a.png'), b = join(out, 'room-b.png');
  await page.screenshot({ path: a });
  await page.waitForTimeout(700);
  await page.screenshot({ path: b });
  for (const [name, region] of Object.entries({ board: BOARD, table: TABLE })) {
    await sharp(a).extract(region).resize(region.width * 2, region.height * 2, { kernel: 'nearest' }).toFile(join(out, `${name}.png`));
    const d = await differenceOf(a, b, region);
    console.log(`roomCheck: the ${name} differs by ${d.toFixed(2)} of 255 between two pictures of the still room (at most ${STILL_DIFF})`);
    if (d > STILL_DIFF) fails.push(`the ${name} flickers in the still room (${d.toFixed(2)} of 255)`);
  }
} finally {
  await browser.close();
  await server.close();
}
for (const f of fails) console.error(`roomCheck: ${f}`);
process.exit(fails.length ? 1 : 0);
