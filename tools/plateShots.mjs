/**
 * The bullseye's steel plate pictured in the game (a video game; src/ui/bullseyePlate.ts): the look's page served by
 * vite (closed at the end), headless on the GPU, at 1366 × 768.
 *
 * - `play` (the default): the mission's battle run until its first column is well down its road, then paused, the HOG
 *   picked (its gun's hit has a side, src/rules/armour.ts) and its call drawn three ways over the column's places at
 *   the impact: along the road into the column (play-front.png: front hits, grey), along it from behind
 *   (play-rear.png: the rear counts as a side, green) and across it (play-across.png: a side hit, green; the crossing
 *   tried along the road until a bullseye lights). The calls are laid straight between two points of the road: where
 *   the road bends under the column (GATE's first column, 25 s in) the two along it miss it, and only the crossing lights.
 * - `sample`: the mission's battle opened and paused, the marks' sample of the plate (src/ui/marksSample.ts,
 *   ?marksSample=plate: a row for each kind of bullseye, in hand, a front hit, a side hit, a pass along a line) laid
 *   round the position, shot from the battle's distance and close (plate-battle.png, plate-close.png); `SAMPLE=figures`
 *   the battle's typed figures instead (figures-battle.png, figures-close.png).
 *
 * The sibling of tools/pickShots.mjs, which pictures the bullseyes of the weapons that pick a unit.
 *
 *   node tools/plateShots.mjs <out folder> [query, rung=4] [mission, geisa-hold] [play | sample]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

/** The sample shot (`SAMPLE`, default the plate's: ?marksSample=<it>, src/ui/marksSample.ts; `figures` the typed figures). */
const SAMPLE = process.env.SAMPLE ?? 'plate';
const out = process.argv[2], query = process.argv[3] ?? 'rung=4', mission = process.argv[4] ?? 'geisa-hold', isSample = process.argv[5] === 'sample';
if (!out) throw new Error('plateShots: node tools/plateShots.mjs <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const [VW, VH] = [1366, 768];
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { console.error(`plateShots: page error: ${e}`); code = 1; });
  await seedSave(page, wonSave(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town']));
  await page.goto(`${origin}look/game.html?${isSample ? `marksSample=${SAMPLE}&` : ''}mission=${mission}&${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 240000 });
  const pause = async on => { if ((await page.evaluate(() => window.__strike.isPaused())) !== on) await page.keyboard.press('Space'); };
  const shot = async name => { await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${name}.png`) }); console.log(`plateShots: ${name} ${JSON.stringify(await page.evaluate(() => window.__strike.markKinds()))}`); };
  await page.mouse.move(VW - 30, VH - 30);
  if (isSample) {
    await pause(true);
    for (const [name, dist] of [[`${SAMPLE}-battle`, 600], [`${SAMPLE}-close`, 260]]) { await page.evaluate(d => window.__strike.lookAtPosition(d), dist); await shot(name); }
  } else {
    // The first column well down its road (inside the marks' ground), the clock paused, the camera over its head.
    await pause(false);
    await page.waitForFunction(() => !!window.__strike.leadIn(0), null, { timeout: 420000, polling: 500 });
    await page.waitForTimeout(Number(process.env.RUN_MS ?? 25000));
    await pause(true);
    await page.evaluate(() => { window.__strike.setMoney(99999); window.__strike.pickType('hog'); const p = window.__strike.leadIn(5); window.__strike.lookAtPoint(p.x, p.y, 380); });
    await page.waitForTimeout(900);
    // (The road over the column's place at the impact, 150 m either side: `a` behind it, `b` ahead.)
    const { a, b } = await page.evaluate(() => window.__strike.aheadOfLead());
    const drawn = async (from, to) => { await page.mouse.move(from.x, from.y, { steps: 3 }); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 12 }); };
    const letGo = async () => { await page.keyboard.press('Escape'); await page.mouse.up(); await page.mouse.move(VW - 30, VH - 30); };
    await drawn(b, a); await shot('play-front'); await letGo();
    await drawn(a, b); await shot('play-rear'); await letGo();
    // Across the road: the crossing moved along it until a bullseye lights (the arcs added to the frame's marks).
    const along = Math.hypot(b.x - a.x, b.y - a.y) || 1, n = { x: -(b.y - a.y) / along, y: (b.x - a.x) / along }, ends = f => { const m = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; return [{ x: m.x - n.x * 70, y: m.y - n.y * 70 }, { x: m.x + n.x * 70, y: m.y + n.y * 70 }]; };
    const arcs = async () => { await page.waitForTimeout(250); return (await page.evaluate(() => window.__strike.markKinds()))[1] ?? 0; };
    let best = { f: 0.5, arcs: -1 };
    for (let f = 0.3; f <= 0.98; f += 0.02) { await drawn(...ends(f)); const k = await arcs(); if (k > best.arcs) best = { f, arcs: k }; await letGo(); }
    await drawn(...ends(best.f)); await shot('play-across'); await letGo();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
