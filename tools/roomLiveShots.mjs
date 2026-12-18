/**
 * The ops room's live mode checked (in the strike video game; `?room=ops&live=1`, docs/roles/rendering.md "The ops room
 * live"), headless on the GPU against a running dev server (tools/roomLive.mjs): the gallery's shot at 1920 x 1080
 * baked and live, each one's frame time (`?timing`: the GPU's own too); then, live, the first cabinet moved 0.5 m in
 * the layout's file (tools/roomLayout.mjs), the time until the page has rebuilt the room, a shot, and the cabinet moved
 * back. Times and errors in report.json. Run under the heavy queue:
 *
 *   node tools/roomLiveShots.mjs <out folder> [origin, default http://localhost:5199/]
 *   node tools/roomLiveShots.mjs <out folder> <origin> shot <name>   (the live shot alone, as <name>.png: tuning)
 *
 * @module
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';
import { formatLayout, setLayout } from './roomLayout.mjs';

const out = process.argv[2], origin = process.argv[3] ?? 'http://localhost:5199/';
if (!out) throw new Error('roomLiveShots: node tools/roomLiveShots.mjs <out folder> [origin]');
mkdirSync(out, { recursive: true });
const FILE = resolve(import.meta.dirname, '../src/ui/room/opsLayout.json'), MOVE = { path: 'cabinets.0.along', by: 0.5 };
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], report = { errors, times: {}, rebuild: {} };
/** The layout's file with `path` moved by `by`. */
const move = (path, by) => { const l = JSON.parse(readFileSync(FILE, 'utf8')); setLayout(l, path, `${by >= 0 ? '+' : ''}${by}`); writeFileSync(FILE, `${formatLayout(l)}\n`); };
/** The gallery at rest on `query`, at 1920 x 1080, ready and settled. */
async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(`${origin}look/game.html?opening=off&room=ops&timing${query}`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  await page.waitForTimeout(4000);
  return page;
}
/** The page's next rebuild's line, ms after now (null: none in `ms`). */
const rebuilt = (page, ms) => page.waitForEvent('console', { predicate: m => m.text().startsWith('ops room live: layout rebuilt'), timeout: ms }).then(() => true, () => false);
let moved = false;
if (process.argv[4] === 'shot') {
  try {
    const live = await open('&live=1');
    await live.screenshot({ path: join(out, `${process.argv[5] ?? 'live-tune'}.png`) });
    report.times.live = await live.evaluate(() => window.__table.frames(120));
  } finally { await browser.close(); }
  console.log(JSON.stringify(report));
  process.exit(0);
}
try {
  const baked = await open('');
  await baked.screenshot({ path: join(out, 'baked-1920x1080.png') });
  report.times.baked = await baked.evaluate(() => window.__table.frames(240));
  await baked.close();
  const live = await open('&live=1');
  await live.screenshot({ path: join(out, 'live-1920x1080.png') });
  report.times.live = await live.evaluate(() => window.__table.frames(240));
  // The hidden key's readout: shown, its line read, hidden again.
  await live.keyboard.press('Backquote'); await live.waitForTimeout(600);
  report.readout = await live.evaluate(() => document.querySelector('.ops-live-readout')?.textContent ?? null);
  await live.screenshot({ path: join(out, 'live-readout-1920x1080.png'), clip: { x: 1500, y: 1040, width: 420, height: 40 } });
  await live.keyboard.press('Backquote');
  // The first cabinet moved 0.5 m south in the file: the time until the page has it.
  let t0 = Date.now(), seen = rebuilt(live, 15000);
  move(MOVE.path, MOVE.by); moved = true;
  report.rebuild.movedSeen = await seen; report.rebuild.movedMs = Date.now() - t0;
  await live.waitForTimeout(1500);
  await live.screenshot({ path: join(out, 'live-cabinet-moved-1920x1080.png') });
  report.times.liveMoved = await live.evaluate(() => window.__table.frames(120));
  t0 = Date.now(); seen = rebuilt(live, 15000);
  move(MOVE.path, -MOVE.by); moved = false;
  report.rebuild.backSeen = await seen; report.rebuild.backMs = Date.now() - t0;
  await live.waitForTimeout(1500);
  await live.screenshot({ path: join(out, 'live-cabinet-back-1920x1080.png') });
  await live.close();
} finally {
  if (moved) move(MOVE.path, -MOVE.by);
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
