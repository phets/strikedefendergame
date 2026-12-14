/**
 * The mission briefings pictured in the game (in the strike video game, a 1985 tower defence on a painted sand table;
 * the owner's approved briefing slide of 2026-12-13; the art director's spec art-direction/briefing-upgrades/SPEC.md
 * 5b): the look's page served by vite (closed at the end), opened headless on the GPU with the opening off, then for
 * each briefed mission (Geisa's four):
 *   <id>-sheet.png: its briefing alone, 1600x1130, the A4 at 4.6 px a millimetre on the board's light (as the approved
 *                   round6/brief-final6.png; window.__brief.picture), from a new game (NOT YET FOUGHT);
 *   <id>-frame.png: the table with its area hatched and the wall's screen down with its briefing, START the keys'
 *                   choice, at 1366x768 (the owner's laptop), every mission open (a save with the first three won);
 * and border-vs-mockup.png (BORDER's sheet beside the approved mock-up, 1:1), measures.json: the briefings' paint steps
 * (each a `board-warm` measure: their count per mission, the worst, the total), the table's frames while they are
 * painted ahead (FRAME_RUNS samples of 300: CPU mean and worst), and a slide change's hold on its bare light.
 *
 *   node tools/briefingShots.mjs <out folder> [mock-up png]       (FRAMES_ONLY=1: the frames alone)
 *
 * @module
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], mockup = process.argv[3];
if (!out) throw new Error('briefingShots: node tools/briefingShots.mjs <out folder> [mock-up png]');
mkdirSync(out, { recursive: true });
const MISSIONS = ['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'];
/** Geisa's first three won (every briefing reachable), BORDER's fastest win kept. */
const WON = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-hold': { won: true, stars: [true, true, false], bestKills: 900, bestS: 692 }, 'geisa-nw': { won: true, stars: [true, false, false], bestKills: 1200, bestS: 801 }, 'geisa-south': { won: false, stars: [false, false, false], bestKills: 0 } } };
const OPEN = { ...WON, missions: { ...WON.missions, 'geisa-south': { won: true, stars: [true, false, true], bestKills: 1500 } } };

const { server, origin } = await startVite({ port: 5423, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], measures = {};
/** A page at the open case with save `save` (none: a new game). */
const caseWith = async save => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { if (s) localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); else localStorage.removeItem('strikedefender.progress.v1'); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`${origin}look/game.html?opening=off`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table' && window.__brief, null, { timeout: 240000 });
  return page;
};
/** The briefings' paint steps so far: per mission their count, worst and total, ms. */
const steps = page => page.evaluate(() => {
  const by = {};
  for (const e of performance.getEntriesByName('board-warm')) {
    const m = /^brief (\S+) ?(\S*)$/.exec(e.detail ?? '');
    if (!m) continue;
    const s = (by[m[1]] ??= { steps: 0, worstMs: 0, worstIs: '', totalMs: 0, all: [] });
    s.steps++; s.totalMs = +(s.totalMs + e.duration).toFixed(1); s.all.push(e.duration);
    if (e.duration > s.worstMs) { s.worstMs = +e.duration.toFixed(2); s.worstIs = m[2]; }
  }
  // (Each mission's steps' median, 95th and 99th percentile and how many went over the 2.5 ms a frame they share.)
  for (const s of Object.values(by)) {
    const a = s.all.sort((x, y) => x - y), at = q => +a[Math.min(a.length - 1, Math.floor(q * a.length))].toFixed(2);
    Object.assign(s, { medianMs: at(0.5), p95Ms: at(0.95), p99Ms: at(0.99), over2_5: a.filter(v => v > 2.5).length });
    delete s.all;
  }
  return by;
});
try {
  // A new game: the table's frames while the briefings are painted ahead, then each sheet (FRAMES_ONLY=1: the frames
  // alone, to tune the wall's look).
  let page = process.env.FRAMES_ONLY ? null : await caseWith(null);
  if (page) {
  measures.paintingAhead = [];
  for (let k = 0; k < Number(process.env.FRAME_RUNS ?? 3); k++) measures.paintingAhead.push(await page.evaluate(() => window.__table.frames(300)));
  await page.waitForFunction(() => !window.__brief.warming(), null, { timeout: 120000 });
  measures.newGameSteps = await steps(page);
  for (const id of MISSIONS) {
    const url = await page.evaluate(m => window.__brief.picture(m), id);
    if (!url) { errors.push(`no briefing picture for ${id}`); continue; }
    writeFileSync(join(out, `${id}-sheet.png`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(`briefingShots: ${id}-sheet`);
  }
  if (mockup) {
    const pair = await page.evaluate(async ([a, b]) => {
      const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
      const [x, y] = await Promise.all([load(a), load(b)]), c = Object.assign(document.createElement('canvas'), { width: x.width + y.width + 20, height: Math.max(x.height, y.height) }), g = c.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.drawImage(x, 0, 0); g.drawImage(y, x.width + 20, 0);
      return c.toDataURL('image/png');
    }, [`data:image/png;base64,${readFileSync(join(out, 'geisa-hold-sheet.png')).toString('base64')}`, `data:image/png;base64,${readFileSync(mockup).toString('base64')}`]);
    writeFileSync(join(out, 'border-vs-mockup.png'), Buffer.from(pair.split(',')[1], 'base64'));
    console.log('briefingShots: border-vs-mockup');
  }
  await page.close();
  }
  // Every mission open: each briefing pulled down by a press on its area; the frame shot once START is in focus.
  page = await caseWith(OPEN);
  await page.waitForFunction(() => !window.__brief.warming(), null, { timeout: 120000 });
  for (const id of MISSIONS) {
    await page.click(`[data-mission="${id}"]`, { force: true });
    await page.waitForFunction(m => window.__brief.shown() === m && window.__brief.isLive(), id, { timeout: 60000 });
    // (The pointer off the words, then the keys' choice back on START: the arrows go round START, BACK.)
    await page.mouse.move(2, 2);
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `${id}-frame.png`) });
    console.log(`briefingShots: ${id}-frame`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__brief.shown() && !window.__board.kind(), null, { timeout: 30000 });
    await page.waitForTimeout(400);
  }
  // A slide change between two briefings (a digit while one is up): its time to land, s, against SLIDE_CHANGE's 0.34 s.
  await page.click('[data-mission="geisa-hold"]', { force: true });
  await page.waitForFunction(() => window.__brief.isLive(), null, { timeout: 60000 });
  measures.slideChangeS = await page.evaluate(() => new Promise(done => {
    const t0 = performance.now();
    dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', bubbles: true }));
    const poll = () => (window.__brief.isLive() && window.__brief.shown() === 'geisa-nw' ? done(+((performance.now() - t0) / 1000).toFixed(3)) : requestAnimationFrame(poll));
    requestAnimationFrame(poll);
  }));
  measures.withSaveSteps = await steps(page);
  await page.close();
} finally {
  const all = Object.values(measures.newGameSteps ?? {});
  measures.worstStepMs = Math.max(0, ...all.map(s => s.worstMs));
  writeFileSync(join(out, 'measures.json'), JSON.stringify({ ...measures, errors }, null, 1));
  console.log(`briefingShots: ${JSON.stringify(measures)}`);
  if (errors.length) console.log(`briefingShots: page errors:\n  ${errors.join('\n  ')}`);
  await browser.close();
  await server.close();
}
