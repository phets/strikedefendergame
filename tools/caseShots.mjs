/**
 * The sunken display case pictured in the game (a video game's chapter screen, src/ui/table/displayCase.ts): the
 * look's page served by vite (closed at the end), opened headless on the GPU with a seeded save, then
 *   overview: the table's 60 degree view;
 *   along:    along the row of compartments;
 *   close:    a lit, a not-owned and a locked compartment, square to the glass (the locked ones through the hook's
 *             `lock`: the rules lock no unit yet);
 *   edge:     the cut edge, the case meeting the table at its right end;
 *   tree:     an owned unit's upgrade tree up;
 *   tables:   the other chapters' tables, each unlocked and risen;
 *   battle:   a battle with a unit picked on its shelf.
 *
 *   node tools/caseShots.mjs <out folder> [WxH]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
const [W, H] = (process.argv[3] ?? '1600x900').split('x').map(Number);
if (!out) throw new Error('caseShots: node tools/caseShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
/** 690 to spend, the viper and the heavy battery bought (tableShots.mjs's save). */
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: { 'geisa-hold': { won: true, stars: [true, true, true], bestKills: 900 }, 'geisa-nw': { won: true, stars: [true, true, false], bestKills: 1200 }, 'geisa-south': { won: true, stars: [true, false, true], bestKills: 1500 } } };
/** The stands drawn locked for the pictures. */
const LOCKED = ['cobra', 'weasel', 'buff', 'c130'];
/** The case's lean back and the middle of its glass up its face, m (src/ui/table/caseLayout.ts). */
const LEAN = (59 * Math.PI) / 180, GLASS_MID = 0.012 + 0.18;

const { server, origin } = await startVite({ port: 5411 });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, SEEDED);
  await page.goto(`${origin}look/game.html?table`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForTimeout(3000);
  const shot = async name => { await page.waitForTimeout(1500); await page.screenshot({ path: join(out, `${name}.png`) }); console.log(`caseShots: ${name}`); };
  await page.evaluate(ids => window.__table.lock(ids), LOCKED);
  await shot('overview');
  const f = await page.evaluate(() => window.__table.frames(300));
  console.log(`caseShots: overview frames: cpu ${f.cpuMs.toFixed(2)} ms, worst ${f.worstMs.toFixed(2)} ms`);
  const d = await page.evaluate(() => window.__table.depot());
  const front = d.z1, pitch = (d.x1 - d.x0 - 0.42) / d.stands.length, bay = k => d.x0 + 0.42 + pitch * (k + 0.5);
  const gy = d.top + GLASS_MID * Math.cos(LEAN), gz = front - GLASS_MID * Math.sin(LEAN);
  const a = Math.PI / 6, up = [0, Math.sin(LEAN), Math.cos(LEAN)], dir = [-Math.sin(a), Math.cos(a) * up[1], Math.cos(a) * up[2]];
  const look = (pos, at, fov) => page.evaluate(([p, l, f]) => window.__table.lookFrom(p, l, f), [pos, at, fov]);
  await look([bay(3) + 1.4 * dir[0], gy + 1.4 * dir[1], gz + 1.4 * dir[2]], [bay(5), gy - 0.03, gz], 46);
  await shot('along');
  await look([bay(4), gy + 0.85 * up[1], gz + 0.85 * up[2]], [bay(4), gy, gz], 40);
  await shot('close');
  await look([bay(0), gy + 0.5 * up[1], gz + 0.5 * up[2]], [bay(0) - 0.12, gy, gz], 40);
  await shot('card');
  await look([d.x1 + 0.32, d.top + 0.26, front + 0.22], [d.x1 - 0.08, d.top + 0.03, front - 0.2], 34);
  await shot('edge');
  await look([d.x0 - 0.3, d.top + 0.3, front + 0.25], [d.x0 + 0.1, d.top + 0.03, front - 0.2], 34);
  await shot('edge-left');
  // The tree of an owned unit up, over the table's own view.
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.waitForTimeout(3000);
  await page.click('[data-offer="viper"]', { force: true });
  await page.waitForTimeout(1500);
  await shot('tree');
  await page.keyboard.press('Escape');
  await page.click('[data-offer="pig"]', { force: true });
  await page.waitForTimeout(800);
  await page.click('[data-offer="pig"]', { force: true });
  await page.waitForTimeout(250);
  await shot('bought');
  // Back to the chooser: the case sinking through the top, then the bare table.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__table.room());
  await page.waitForTimeout(650);
  await page.screenshot({ path: join(out, 'sinking.png') });
  await page.waitForTimeout(2500);
  await shot('chooser');
  await page.close();
  // The other chapters' tables: each unlocked as a result unlocks it (tools/unlockCheck.mjs), then risen.
  const won = { won: true, stars: [true, true, true], bestKills: 10 };
  const others = [
    { seat: 1, name: 'luebeck', save: { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: {} } },
    { seat: 2, name: 'harz', save: { version: 1, currency: 2000, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: Object.fromEntries(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'].map(id => [id, won])) } },
  ];
  for (const c of others) {
    const other = await browser.newPage({ viewport: { width: W, height: H } });
    other.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    await other.addInitScript(sv => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(sv)); sessionStorage.setItem('seeded', '1'); } }, c.save);
    await other.goto(`${origin}look/game.html`, { waitUntil: 'load', timeout: 180000 });
    await other.waitForFunction(() => window.__table?.afterResult && window.__table?.ready, null, { timeout: 240000 });
    await other.evaluate(async k => { await window.__table.afterResult(k); window.__table.unlock(k); }, c.seat);
    await other.waitForTimeout(6000);
    await other.evaluate(k => window.__table.seat(k), c.seat);
    await other.waitForTimeout(6000);
    await other.screenshot({ path: join(out, `table-${c.name}.png`) });
    console.log(`caseShots: table-${c.name}`);
    await other.close();
  }
  // A battle, a unit picked on its shelf.
  const battle = await browser.newPage({ viewport: { width: W, height: H } });
  battle.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  await battle.goto(`${origin}look/game.html?mission=free&cash=20000`, { waitUntil: 'load', timeout: 180000 });
  await battle.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  await battle.waitForTimeout(2000);
  await battle.locator('[data-stand="0"]').dispatchEvent('pointerdown');
  await battle.waitForTimeout(1200);
  await battle.screenshot({ path: join(out, 'battle.png') });
  console.log('caseShots: battle');
  await battle.close();
} finally {
  await browser.close();
  await server.close();
}
for (const e of errors) console.error(`caseShots: page error: ${e}`);
process.exitCode = errors.length ? 1 : 0;
