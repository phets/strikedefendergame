/**
 * The opening and the case chooser pictured in the game (a video game's first screen and chapter screen; the owner's
 * opening, case and loading, 2026-12-11; src/ui/table/tableOpening.ts, room.ts, tableScene.ts): the look's page served
 * by vite (closed at the end), opened headless on the GPU with a seeded save, then
 *   live-*:    the page from its first paint (the olive screen, the opening, the loading on its title frame, the case
 *              opening), a picture every LIVE_EVERY_MS;
 *   open-*:    the opening's beats on a held clock (__table.holdOpening): the bare light, the logo slide going on and
 *              on, the case dropped and down, 1985 at about 30 % and 70 %, full, the slide off, the latches, the lid,
 *              the camera easing in;
 *   chooser-*: the open case, a mission's area under the pointer, a press hatching it, a unit bought (its drop and
 *              after), a press on a unit too dear;
 *   switch-*:  the map switched (the same map: shut, its name's slide changed to a staged LÜBECK, loaded again,
 *              reopened: __table.switchMap), a strip;
 *   return-*:  the way back from a battle (its dive and return rehearsed, __table.trip), a star filled in live;
 * and the measures (measures.json): every frame's gap from the first paint, by the opening's part (moving before the
 * title frame, still on it while the battle loads, moving again as the case opens), the longest of each; the frame
 * times (ms, the GPU waited) at the title frame and over the chooser.
 *
 *   node tools/caseChooserShots.mjs <out folder> [WxH]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
const [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('caseChooserShots: node tools/caseChooserShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
/** 690 to spend, the viper and the heavy battery bought, three missions won with some stars. */
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-hold': { won: true, stars: [true, true, true], bestKills: 900 }, 'geisa-nw': { won: true, stars: [true, true, false], bestKills: 1200 }, 'geisa-south': { won: true, stars: [true, false, true], bestKills: 1500 } } };
/** How often the live page is pictured, ms, and for how long at most. */
const LIVE_EVERY_MS = 1000, LIVE_FOR_MS = Number(process.env.LIVE_FOR_MS ?? 90000);
/** The title frame on the opening's clock (src/ui/table/openingTimeline.ts TITLE_AT), the outline's tracing (TRACE_S),
 * and when a held, done loading's case starts to open (after the tracing and its fullHoldS). */
const TITLE_AT = 6.5, TRACE_S = 1.6, FROM = TITLE_AT + TRACE_S + 0.5;
/** The opening's held beats: name, clock (s), the loading's share, whether it is done. */
const BEATS = [
  ['open-00-light', 0.2, 0, false],
  ['open-01-logo-in', 1.05, 0, false],
  ['open-02-logo-on', 2.6, 0, false],
  ['open-03-case-drop', 4.45, 0, false],
  ['open-04-case-down', 5.6, 0, false],
  // (The year's slide crossing the light's edge onto the lid, POINT ALPHA first.)
  ['open-04a-year-in', 5.75, 0, false],
  ['open-04b-year-in', 5.85, 0, false],
  ['open-04c-year-in', 5.95, 0, false],
  ['open-04d-year-in', 6.1, 0, false],
  ['open-05-year-30', 8, 0.3, false],
  ['open-06-year-70', 8, 0.7, false],
  ['open-07-year-full', FROM - 0.2, 1, true],
  ['open-08-slide-off', FROM + 0.25, 1, true],
  ['open-09-latches', FROM + 0.85, 1, true],
  ['open-10-lid-half', FROM + 1.6, 1, true],
  ['open-11-camera-mid', FROM + 1.9, 1, true],
  ['open-12-opened', FROM + 3.2, 1, true],
];

const { server, origin } = await startVite({ port: 5419, hmr: false });
// (No hot reload: a source saved during a run reloaded the page under the pictures.)
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], measures = {};
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, SEEDED);
  // (Every frame's gap from the first paint, with the opening's part then: 'olive' until the table is shown (its primer frames drawn under the olive screen too),
  // 'moving' before the title frame, 'still' on it, 'opening' after it, 'chooser' once the case is open.)
  await page.addInitScript(() => {
    const gaps = window.__gaps = []; let last = performance.now();
    const tick = now => {
      const o = window.__table?.opening, view = window.__table?.view;
      const part = !o || window.__tableShownAt === undefined ? 'olive' : view === 'table' ? 'chooser' : o.title || o.still ? 'still' : o.lid > 0 || o.done || (o.share >= 1 && o.t > 6.5) ? 'opening' : 'moving';
      gaps.push([Math.round(now - last), part, o ? +o.t.toFixed(2) : -1]); last = now;
      if (gaps.length < 20000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await page.goto(`${origin}look/game.html`, { waitUntil: 'commit', timeout: 180000 });
  for (let k = 0; Date.now() - t0 < LIVE_FOR_MS; k++) {
    await page.waitForTimeout(Math.max(0, t0 + k * LIVE_EVERY_MS - Date.now()));
    const o = await page.evaluate(() => (window.__table ? { ...window.__table.opening, view: window.__table.view } : null)).catch(() => null);
    await page.screenshot({ path: join(out, `live-${String(k).padStart(2, '0')}.png`) });
    console.log(`caseChooserShots: live ${k} at ${((Date.now() - t0) / 1000).toFixed(1)} s ${o?.t !== undefined ? `t ${o.t.toFixed(1)} share ${o.share.toFixed(2)} fill ${o.fill.toFixed(2)} lid ${o.lid.toFixed(2)} ${o.title ? 'still' : ''} ${o.view}` : '(olive)'}`);
    if (o?.view === 'table') break;
  }
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 240000 });
  measures.openS = (Date.now() - t0) / 1000;
  const gaps = await page.evaluate(() => window.__gaps);
  const worst = {};
  for (const [g, part] of gaps) worst[part] = Math.max(worst[part] ?? 0, g);
  measures.worstGapMs = worst;
  measures.stillOver1s = gaps.filter(([g, part]) => part === 'still' && g > 1000).map(([g]) => g);
  // (Every frame over 50 ms outside the still part: where it fell on the opening's clock.)
  measures.movingOver50 = gaps.filter(([g, part]) => part !== 'still' && part !== 'olive' && g > 50).map(([g, part, t]) => `${g} ms ${part} at t ${t}`);
  // (Every moving frame over a frame at 60 Hz (17 ms with the timer's rounding): where the budget is broken.)
  measures.movingOver17 = gaps.filter(([g, part]) => (part === 'moving' || part === 'opening') && g > 17).map(([g, part, t]) => `${g} ms ${part} at t ${t}`);
  await page.waitForTimeout(1500);
  const shot = async name => { await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${name}.png`) }); console.log(`caseChooserShots: ${name}`); };
  for (const [name, t, share, isDone] of BEATS) {
    await page.evaluate(([a, b, c]) => window.__table.holdOpening(a, b, c), [t, share, isDone]);
    await shot(name);
    if (name === 'open-06-year-70') measures.title = await page.evaluate(() => window.__table.frames(120));
  }
  await page.evaluate(() => window.__table.holdOpening(null));
  await page.waitForFunction(() => window.__table.view === 'table', null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  await shot('chooser-1-overview');
  measures.chooser = await page.evaluate(() => window.__table.frames(300));
  // A mission's area under the pointer: the second mission's writing.
  const nw = await page.locator('[data-mission="geisa-nw"]').boundingBox();
  if (nw) {
    await page.mouse.move(nw.x + nw.width / 2 + 40, nw.y + nw.height / 2 + 30, { steps: 4 }); await shot('chooser-2-hover');
    // (And a second area under the pointer, the picked one hatched: its border bolder over the hatching.)
    await page.mouse.click(nw.x + nw.width / 2 + 40, nw.y + nw.height / 2 + 30); await page.waitForTimeout(250); await shot('chooser-3-hatching');
    await page.waitForTimeout(800); await page.mouse.move(5, 5); await shot('chooser-4-hatched');
    await page.mouse.move(nw.x + nw.width / 2 + 40, nw.y + nw.height / 2 + 30, { steps: 4 }); await shot('chooser-4b-hatched-hover');
    await page.mouse.move(5, 5);
  }
  // A unit bought: its label pressed, the model dropping in.
  await page.click('[data-offer="weasel"]', { force: true });
  await page.waitForTimeout(120);
  await page.screenshot({ path: join(out, 'chooser-5-buying.png') });
  await page.waitForTimeout(900);
  await shot('chooser-6-bought');
  // A press on a unit too dear (the bomber at 500 with 440 left): nothing happens.
  await page.click('[data-offer="buff"]', { force: true });
  await shot('chooser-7-too-dear');
  // The map switched (the same map: shut, loaded again, reopened), the shut case's name slide changed from the
  // chapter's (GEISA) to a staged next one's (LÜBECK: the checks' name, no chapter): a picture about every 130 ms.
  await page.evaluate(() => window.__table.switchMap('geisa', 'LÜBECK'));
  for (let k = 0; k < 36; k++) { await page.waitForTimeout(30); await page.screenshot({ path: join(out, `switch-1-${String(k).padStart(2, '0')}.png`) }); }
  await page.waitForFunction(() => window.__table.view === 'table', null, { timeout: 120000 });
  await shot('switch-3-reopened');
  // The way back from a battle: a star taken as not yet shown, the dive and the return rehearsed.
  await page.evaluate(() => window.__table.forgetStar('geisa-nw', 1));
  const trip = page.evaluate(() => window.__table.trip('geisa-hold'));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, 'return-0-dive.png') });
  await trip;
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, 'return-1-rising.png') });
  // (Back over the case, the won star filled in live: a picture about every 150 ms over its wait and fill,
  // return-2-star-0 on.)
  for (let k = 0; k < 24; k++) { await page.screenshot({ path: join(out, `return-2-star-${k}.png`) }); await page.waitForTimeout(60); }
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, 'return-3-back.png') });
  console.log('caseChooserShots: return');
  measures.afterReturn = await page.evaluate(() => window.__table.frames(200));
} finally {
  writeFileSync(join(out, 'measures.json'), JSON.stringify({ ...measures, errors }, null, 1));
  console.log(`caseChooserShots: ${JSON.stringify(measures)}`);
  if (errors.length) console.log(`caseChooserShots: page errors:\n  ${errors.join('\n  ')}`);
  await browser.close();
  await server.close();
}
