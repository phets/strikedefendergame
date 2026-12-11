/**
 * The endless table pictured and measured (a video game's chapter screen, src/ui/table/room.ts): the look's page served
 * by vite (closed at the end), headless on the GPU with a seeded save. Each step's still into `<out>`:
 *   table:   over the table (Geisa, opened past the chooser: `?table`), a mission zoomed (the shelf's and the signs'
 *            shadows), a new game's table; the frame times over the table (the GPU waited for each frame).
 *   chooser: the first screen, the dossiers (Geisa and Lübeck open, the Harz locked, three to come), a press on the
 *            locked one refused (its shake), the rise into Geisa's sand map and the sink back as frame sequences on a
 *            held clock (rise-NN, sink-NN), a chapter's unlocking on its dossier (unlock-NN), a new game's chooser;
 *            the frame times on the chooser, through a rise and over the risen table.
 *   wayback: the chapter card's index tab over the table, its press (the sink back, frames on a held clock: back-NN),
 *            a right-click over the whole table back to the chooser, and a right-click with a sign zoomed (back over
 *            the table only).
 *
 *   maps:    each chapter's sand table over the whole table (every chapter open), its relief's size logged: the
 *            mat and the map's alignment (works on main's room too: the hook's room() then seat(k)).
 *
 *   node tools/endlessShots.mjs <out folder> [table,chooser] [W x H] [rung]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], what = (process.argv[3] ?? 'table').split(','), [W, H] = (process.argv[4] ?? '1366x768').split('x').map(Number);
const rung = Number(process.argv[5] ?? 0);
if (!out) throw new Error('endlessShots: node tools/endlessShots.mjs <out folder> [table] [WxH] [rung]');
mkdirSync(out, { recursive: true });
const won = stars => ({ won: true, stars, bestKills: 900 });
/** 7 stars of Geisa's 12, 690 to spend, the viper and the heavy battery bought (the lead's worst case). */
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-hold': won([true, true, true]), 'geisa-nw': won([true, true, false]), 'geisa-south': won([true, false, true]) } };
/** Every mission of the three chapters won with every star: all three chapters open. */
const ALL_OPEN = { ...SEEDED, missions: Object.fromEntries(['geisa', 'luebeck', 'harz'].flatMap(c => [1, 2, 3, 4, 5].map(k => [`${c}-${k}`, won([true, true, true])]))) };
/** Nine of Geisa's stars: Lübeck Bay open, the Harz locked (the owner's round-1 mock-ups). */
const OPENED = { ...SEEDED, missions: { 'geisa-hold': won([true, true, true]), 'geisa-nw': won([true, true, true]), 'geisa-south': won([true, true, true]) } };
const { server, origin } = await startVite({ port: 5394 });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);

/** A page on the chapter screen with `save` (null: a new game). */
async function open(save, query = 'table') {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error(`endlessShots: page error: ${e}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`endlessShots: ${m.text()}`); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { if (s) localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); else localStorage.clear(); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`${origin}look/game.html?${query}&rung=${rung}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForTimeout(2500);
  return page;
}
const shot = async (page, name) => { await page.screenshot({ path: join(out, `${name}.png`) }); console.log(`endlessShots: ${name}`); };
/** The frame times of `n` frames now, each one's GPU work waited for. */
const frames = async (page, where, n = 120) => {
  const m = await page.evaluate(k => window.__table.frames(k), n);
  console.log(`endlessShots: frames ${where} (rung ${rung}, ${W}x${H}): ${m.cpuMs.toFixed(2)} ms mean, worst ${m.worstMs.toFixed(2)} ms (GPU waited)`);
};

try {
  if (what.includes('table')) {
    const page = await open(SEEDED);
    await shot(page, 'table-overview');
    await frames(page, 'over the table');
    await page.click('[data-mission="geisa-town"]', { force: true });
    await page.waitForTimeout(3800);
    await shot(page, 'table-mission');
    await page.close();
    const fresh = await open(null);
    await shot(fresh, 'table-new-game');
    await fresh.close();
  }
  if (what.includes('chooser')) await chooser();
  if (what.includes('wayback')) await wayBack();
  if (what.includes('maps')) await maps();
} finally {
  await browser.close();
  await server.close();
}

/** Frames of `name` on a held clock (held before the page's own time, so letting it go ends every move at once): `n` steps of `stepS` from `fromS`, each drawn before its shot. */
async function held(page, name, fromS, n, stepS) {
  for (let k = 0; k <= n; k++) {
    await page.evaluate(t => window.__table.at(t), fromS + k * stepS);
    await page.waitForTimeout(160);
    await shot(page, `${name}-${String(k).padStart(2, '0')}`);
  }
}

/** The chooser's stills, sequences and frame times. */
async function chooser() {
  const page = await open(OPENED, '');
  // (Every open chapter's sand table made behind the first frames.)
  await page.waitForTimeout(6000);
  await shot(page, 'chooser');
  await frames(page, 'on the chooser');
  await page.click('[data-chapter="2"]', { force: true });
  await page.waitForTimeout(90);
  await shot(page, 'chooser-refused');
  await page.waitForTimeout(800);
  // The rise into Geisa's map, then the sink back, on a held clock (0.15 s a frame over the 1.5 s).
  await page.evaluate(() => window.__table.at(1));
  await page.waitForTimeout(200);
  await page.click('[data-chapter="0"]', { force: true });
  await page.waitForTimeout(300);
  await held(page, 'rise', 1, 11, 0.15);
  await page.evaluate(() => window.__table.at(null));
  await page.waitForTimeout(1500);
  await shot(page, 'chooser-risen');
  await frames(page, 'over the risen table');
  await page.evaluate(() => window.__table.at(3));
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await held(page, 'sink', 3, 11, 0.15);
  await page.evaluate(() => window.__table.at(null));
  await page.waitForTimeout(800);
  // A rise timed as it plays (the clock running), every frame's GPU work waited for.
  await page.keyboard.press('Digit2');
  await frames(page, 'through the rise into Lübeck Bay', 400);
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2500);
  await page.close();
  // Lübeck Bay's unlocking on its dossier (tied and sealed), as after the result that opens it.
  const locked = await open(SEEDED, '');
  await locked.waitForTimeout(3000);
  await unlocking(locked);
  await locked.close();
  const all = await open(ALL_OPEN, '');
  await all.waitForTimeout(1500);
  await shot(all, 'chooser-all-open');
  await all.close();
  const fresh = await open(null, '');
  await fresh.waitForTimeout(1500);
  await shot(fresh, 'chooser-new-game');
  await fresh.close();
}

/** Lübeck Bay's unlocking on `page` (its seat locked), on a held clock. */
async function unlocking(page) {
  await page.evaluate(() => window.__table.afterResult(1));
  await page.evaluate(() => window.__table.at(5));
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__table.unlock(1));
  await held(page, 'unlock', 5, 6, 0.6);
  await page.evaluate(() => window.__table.at(null));
}

/** The way back from a sand table to the chooser: the card's tab, a right-click. */
async function wayBack() {
  const page = await open(OPENED, '');
  await page.waitForTimeout(4000);
  await page.click('[data-chapter="0"]', { force: true });
  await page.waitForTimeout(3000);
  await shot(page, 'wayback-table');
  // (The clock held where it stands, then the tab pressed: its sink on that held clock.)
  const t0 = await page.evaluate(() => { const t = window.__table.now(); window.__table.at(t); return t; });
  await page.waitForTimeout(200);
  await page.click('[data-back]', { force: true });
  await page.waitForTimeout(200);
  await held(page, 'back', t0, 5, 0.3);
  await page.evaluate(() => window.__table.at(null));
  await page.waitForTimeout(800);
  console.log(`endlessShots: after the tab: ${await page.evaluate(() => window.__table.view)}`);
  await page.click('[data-chapter="0"]', { force: true });
  await page.waitForTimeout(3000);
  await page.click('[data-mission="geisa-nw"]', { force: true });
  await page.waitForTimeout(2000);
  await page.mouse.click(683, 300, { button: 'right' });
  await page.waitForTimeout(2000);
  console.log(`endlessShots: a right-click with a sign zoomed: ${await page.evaluate(() => window.__table.view)} (back over the table)`);
  await shot(page, 'wayback-unzoomed');
  await page.mouse.click(683, 300, { button: 'right' });
  await page.waitForTimeout(3000);
  console.log(`endlessShots: a right-click over the whole table: ${await page.evaluate(() => window.__table.view)}`);
  await shot(page, 'wayback-rightclick');
  await page.close();
}

/** Each chapter's sand table, its relief's size where the hook gives it. */
async function maps() {
  const page = await open(ALL_OPEN, '');
  await page.waitForTimeout(3000);
  for (const [k, name] of ['geisa', 'luebeck', 'harz'].entries()) {
    await page.evaluate(() => window.__table.room());
    await page.waitForTimeout(3000);
    await page.evaluate(j => window.__table.seat(j), k);
    await page.waitForTimeout(9000);
    const size = await page.evaluate(() => window.__table.relief?.() ?? null);
    console.log(`endlessShots: map ${name}: ${size ? `${size.w.toFixed(3)} x ${size.d.toFixed(3)} m, aspect ${(size.w / size.d).toFixed(3)}, cut ${Math.round(size.cutW)} x ${Math.round(size.cutD)} m` : 'size not given'}`);
    await shot(page, `map-${name}`);
  }
  await page.close();
}
