/**
 * The mission slide's borders pictured in the game (a video game's mission chooser; the owner, 2026-12-13: "correct
 * the mission selection projection with these borders"; src/ui/table/missionSlide.ts, missionBorders.ts): the look's
 * page served by vite (closed at the end), opened headless on the GPU with the opening off and a seeded save, at twice
 * the pixels (the same camera, for close crops), then
 *   overview:  the open case, nothing under the pointer;
 *   hover-<k>: each mission's area under the pointer (on its writing);
 *   dive-<k>-start, dive-<k>-end: each mission's dive from the case (a rehearsed trip, __table.trip), 0.3 s in and
 *              just before it hands over to the battle;
 * and the measures (measures.json): the slide's paint (the `mission-slide-paint` measure, ms), the chooser's frames
 * (FRAME_RUNS samples of 300, each its CPU mean and worst frame).
 *
 *   node tools/missionBordersShots.mjs <out folder> [WxH]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
const [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('missionBordersShots: node tools/missionBordersShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
/** Three missions won with some stars (caseChooserShots' save). */
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-hold': { won: true, stars: [true, true, true], bestKills: 900 }, 'geisa-nw': { won: true, stars: [true, true, false], bestKills: 1200 }, 'geisa-south': { won: true, stars: [true, false, true], bestKills: 1500 } } };
const MISSIONS = ['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'];

const { server, origin } = await startVite({ port: 5421, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], measures = {};
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, SEEDED);
  await page.goto(`${origin}look/game.html?opening=off`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  await page.waitForTimeout(3000);
  measures.paintMs = await page.evaluate(() => performance.getEntriesByName('mission-slide-paint').map(e => Math.round(e.duration)));
  const shot = async name => { await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${name}.png`) }); console.log(`missionBordersShots: ${name}`); };
  await page.mouse.move(2, 2);
  await shot('overview');
  measures.chooser = [];
  for (let k = 0; k < Number(process.env.FRAME_RUNS ?? 6); k++) measures.chooser.push(await page.evaluate(() => window.__table.frames(300)));
  for (const [k, id] of MISSIONS.entries()) {
    const b = await page.locator(`[data-mission="${id}"]`).boundingBox();
    if (!b) { console.log(`missionBordersShots: no writing for ${id}`); continue; }
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await shot(`hover-${k + 1}`);
  }
  // The dives: 0.3 s in, and near their end (the dive is 1.8 s: tableDive.ts DIVE_S); the case open again after each.
  await page.mouse.move(2, 2);
  for (const [k, id] of MISSIONS.entries()) {
    const at = Date.now(), trip = page.evaluate(m => window.__table.trip(m), id);
    await page.waitForTimeout(300); await page.screenshot({ path: join(out, `dive-${k + 1}-start.png`) });
    await page.waitForTimeout(Math.max(0, 1650 - (Date.now() - at))); await page.screenshot({ path: join(out, `dive-${k + 1}-end.png`) });
    await trip;
    await page.waitForFunction(() => window.__table.view === 'table', null, { timeout: 120000 });
    await page.waitForTimeout(1500);
    console.log(`missionBordersShots: dive ${id}`);
  }
} finally {
  writeFileSync(join(out, 'measures.json'), JSON.stringify({ ...measures, errors }, null, 1));
  console.log(`missionBordersShots: ${JSON.stringify(measures)}`);
  if (errors.length) console.log(`missionBordersShots: page errors:\n  ${errors.join('\n  ')}`);
  await browser.close();
  await server.close();
}
