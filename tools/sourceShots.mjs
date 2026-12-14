/**
 * BORDER's sources pictured and logged (in the strike video game; the owner, 2026-12-14: "the enemies should be
 * rolling out of buildings in areas A and B"): the look's one file (tools/lookGame.mjs), headless on the GPU, the
 * mission's battle started by its address. It logs where B's first columns appear against B's halls (the farm on the
 * far ground east of the table), pictures B's biggest hall at each of its damage stages and through its collapse, bombs
 * a row of the farm's halls with a real strike (the BUFF's stick, through the rules' own orderStrike), brings the rest
 * down, then runs on to B's next turn and logs it passing with no column (src/rules/frontSources.ts).
 *
 *   node tools/sourceShots.mjs <look file> <out folder> [query, rung=0]
 *
 * The shots are geisa-hold battle frames: they show the enemy's reserve, so they are for the lead, not the owner.
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, lookFileUrl } from './lib/lookPage.mjs';

const [file, out, query = 'rung=0'] = process.argv.slice(2);
if (!file || !out) throw new Error('sourceShots: node tools/sourceShots.mjs <look file> <out folder> [query]');
mkdirSync(out, { recursive: true });
/** The farm's box (m1.json's source B) and its biggest hall's index. */
const FARM = { x0: 2030, y0: -3960, x1: 2300, y1: -3730 }, BIG = 33472;
const browser = await launchBrowser(AWAKE_FLAGS);
const log = [], report = { query, log, errors: [] };
const note = (what, data) => { const row = { what, ...data }; log.push(row); console.log(`sourceShots: ${JSON.stringify(row)}`); };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => { report.errors.push(String(e)); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) report.errors.push(m.text().slice(0, 300)); });
  await page.goto(lookFileUrl(file, `${query}&mission=geisa-hold`), { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 420000 });
  const hook = (fn, arg) => page.evaluate(fn, arg);
  const B = async () => (await hook(() => window.__strike.sources())).find(z => z.id === 'B');
  const shot = async name => { await page.mouse.move(4, 4); await page.screenshot({ path: join(out, `${name}.png`) }); };
  const look = (at, dist, el = 0.75, az = 0.6) => hook(c => window.__strike.lookFrom(c), { at, az, el, dist });
  const waitTime = t => page.waitForFunction(at => window.__strike.time() >= at, t, { timeout: 600000, polling: 100 });
  const b0 = await B();
  note('B zone', { halls: b0.halls.map(h => [h.index, h.x, h.y, h.reach]) });
  // B's first columns: fast to its first turn (2:00), then where its vehicles stand.
  await hook(() => window.__strike.setSpeed(8));
  await waitTime(119);
  await hook(() => window.__strike.setSpeed(1));
  await look({ x: 2160, y: -3800 }, 520, 0.9);
  await waitTime(121.5);
  const inFarm = (await hook(() => window.__strike.roadVehicles())).filter(v => v.x >= FARM.x0 && v.x <= FARM.x1 && v.y >= FARM.y0 && v.y <= FARM.y1);
  const near = p => b0.halls.map(h => ({ index: h.index, d: Math.round(Math.hypot(h.x - p.x, h.y - p.y)) })).sort((p, q) => p.d - q.d)[0];
  note('B first column', { time: await hook(() => window.__strike.time()), inFarm: inFarm.map(v => ({ x: Math.round(v.x), y: Math.round(v.y), nearestHall: near(v) })), B: await B() });
  await shot('b-first-column');
  await waitTime(130);
  await shot('b-first-column-out');
  // The biggest hall's stages, close up, through the rules' own hurtBuildings.
  const big = b0.halls.find(h => h.index === BIG);
  await look({ x: big.x, y: big.y }, 170, 0.6, 2.4);
  await page.waitForTimeout(2500);
  await shot('hall-0-intact');
  note('damaged', { hit: await hook(([x, y]) => window.__strike.damageAround(x, y, 1, 0.5), [big.x, big.y]), staged: (await hook(() => window.__strike.staged())).filter(s => s.index === BIG) });
  await page.waitForTimeout(3000);
  await shot('hall-1-damaged');
  note('burning', { hit: await hook(([x, y]) => window.__strike.damageAround(x, y, 1, 0.15), [big.x, big.y]), staged: (await hook(() => window.__strike.staged())).filter(s => s.index === BIG) });
  await page.waitForTimeout(4000);
  await shot('hall-2-burning');
  note('fallen', { down: await hook(([x, y]) => window.__strike.bringDown(x, y, 1), [big.x, big.y]) });
  for (const t of [1, 4, 12]) { await page.waitForTimeout(t === 1 ? 1000 : t === 4 ? 3000 : 8000); await shot(`hall-3-collapse-${t}s`); }
  // A real strike: the BUFF's stick along the row of long halls on the farm's east side.
  const row = b0.halls.filter(h => Math.abs(h.x - 2224) < 6).sort((p, q) => p.y - q.y);
  const from = { x: 2224, y: row[row.length - 1].y + 10 }, to = { x: 2224, y: row[0].y - 10 };
  note('strike', { ordered: await hook(([a, b]) => window.__strike.strikeLine('buff', a, b), [from, to]), from, to });
  await look({ x: 2224, y: -3855 }, 420, 0.8, 2.4);
  const t0 = await hook(() => window.__strike.time());
  await page.waitForFunction(([t, n]) => window.__strike.time() > t + 90 || window.__strike.fallen().length > n, [t0, (await hook(() => window.__strike.fallen())).length], { timeout: 300000, polling: 200 });
  await page.waitForTimeout(6000);
  await shot('strike-row');
  note('after strike', { B: await B() });
  // The rest of B's big halls brought down: B flattened.
  for (const h of (await B()).halls.filter(q => q.isStanding)) await hook(([x, y]) => window.__strike.bringDown(x, y, 1), [h.x, h.y]);
  const flat = await B();
  note('B flattened', { time: await hook(() => window.__strike.time()), isFlattened: flat.isFlattened, standing: flat.halls.filter(h => h.isStanding).length, sent: flat.sent, rolled: flat.rolled });
  await look({ x: 2160, y: -3830 }, 600, 0.85, 2.4);
  await page.waitForTimeout(8000);
  await shot('b-flattened');
  // On to B's next turn (wave 16 of the list, from 0: 15, near 6:25) and past it.
  const sentBefore = flat.sent.length;
  await hook(() => window.__strike.setSpeed(8));
  await page.waitForFunction(n => window.__strike.sources().find(z => z.id === 'B').sent.length > n, sentBefore, { timeout: 600000, polling: 200 });
  await page.waitForTimeout(1500);
  await hook(() => window.__strike.setSpeed(1));
  const after = await B();
  note('B next turn', { time: await hook(() => window.__strike.time()), sent: after.sent, rolled: after.rolled, inFarm: (await hook(() => window.__strike.roadVehicles())).filter(v => v.x >= FARM.x0 && v.x <= FARM.x1 && v.y >= FARM.y0 && v.y <= FARM.y1).length });
  await shot('b-next-turn');
} catch (e) { console.error(`sourceShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
process.exit(code);
