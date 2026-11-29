// The columns' marks and the pass's "!" pictured in the game (a video game; src/ui/columnMarks.ts, src/ui/threatSign.ts):
// the look's page served by vite (closed at the end), headless on the GPU, a save with Geisa done; the mission's battle
// run until a column is on its road, paused, then the A-10 picked and a call aimed at the column's lead: hovered
// (chevrons out, strips, ghosts), pressed and dragged across it (ghosts filling, the "!" where guns reach the pass),
// released (the strips lingering) and later (gone); each with a 2× crop round the lead and the frames' times.
//
//   node tools/columnShots.mjs <out folder> [query, rung=4] [mission, luebeck-1]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createServer } from 'vite';

const out = process.argv[2], query = process.argv[3] ?? 'rung=4', mission = process.argv[4] ?? 'luebeck-1';
if (!out) throw new Error('columnShots: node tools/columnShots.mjs <out folder> [query] [mission]');
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, root: '.', base: './', publicDir: false, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
const save = { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4'].map(id => [id, won])) };
const report = { query, shots: {}, errors: [] };
let code = 0;
try {
  // (VIEW=1366x768: another screen size; LIVE=1: the call drawn while the battle runs, along the road over where the
// column will be, twice, the long frames of each drag listed.)
const [VW, VH] = (process.env.VIEW ?? '1280x720').split('x').map(Number);
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e)); console.error(`columnShots: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { report.errors.push(m.text().slice(0, 400)); console.error(`columnShots: ${m.text().slice(0, 400)}`); } });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/look/game.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready, null, { timeout: 180000 });
  await page.evaluate(m => window.__table.pick(m), mission);
  await page.waitForFunction(() => window.__table.lamp === 'lit', null, { timeout: 300000, polling: 250 });
  await page.evaluate(m => window.__table.start(m), mission);
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
  // A column on its road, its lead's place at the impact on the screen.
  const AA = !!process.env.AA;
  await page.waitForFunction(aa => !!window.__strike.leadIn(0, aa), AA, { timeout: 420000, polling: 500 });
  // (More of the column on the road, then the camera brought over its lead's place at the impact.)
  await page.waitForTimeout(Number(process.env.RUN_MS ?? 15000));
  // (PICK=c130: the C-130 bought and arrived, a drop's call drawn in place of the A-10's.)
  const PICK = process.env.PICK ?? 'hog';
  if (PICK !== 'hog') { await page.evaluate(id => { window.__strike.setMoney(9999); window.__strike.buyNow(id); }, PICK); await page.waitForTimeout(800); }
  await page.keyboard.press('Space');
  await page.evaluate(([aa, pick]) => { window.__strike.setMoney(9999); window.__strike.pickType(pick); const p = window.__strike.leadIn(5, aa); if (p && !new URLSearchParams(location.search).has('defaultCamera')) window.__strike.lookAtPoint(p.x, p.y, Number(new URLSearchParams(location.search).get('shotDist') ?? 700)); }, [AA, PICK]);
  await page.waitForTimeout(1500);
  const paces = ms => page.evaluate(t => new Promise(done => { const g = []; let last = performance.now(); const t0 = last; const tick = () => { const n = performance.now(); g.push(n - last); last = n; if (n - t0 < t) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); done({ mean: +(g.reduce((a, b) => a + b, 0) / g.length).toFixed(1), p99: +g[Math.floor(g.length * 0.99)].toFixed(1), worst: +g[g.length - 1].toFixed(1) }); } }; requestAnimationFrame(tick); }), ms);
  // (Over an anti-aircraft vehicle: the camera is over its place at the impact, so the call is drawn across the
  // screen's middle.)
  // (A drop: a line every team can glide from to a free roof, found by the rules' own preview.)
  const spot = PICK !== 'hog' ? await page.evaluate(() => window.__strike.dropSpot()) : null;
  if (PICK !== 'hog') console.log(`columnShots: drop line ${JSON.stringify(spot)}`);
  const ahead = spot ?? (AA || PICK !== 'hog') ? spot ?? { a: { x: VW / 2 - 50, y: VH / 2 }, b: { x: VW / 2 + 50, y: VH / 2 } } : await page.evaluate(() => window.__strike.aheadOfLead());
  const mid = { x: (ahead.a.x + ahead.b.x) / 2, y: (ahead.a.y + ahead.b.y) / 2 };
  const shot = async (name, wait = 500, timed = true) => {
    await page.waitForTimeout(wait);
    await page.screenshot({ path: join(out, `${name}.png`) });
    const left = Math.max(0, Math.min(1280 - 400, Math.round(mid.x - 200))), top = Math.max(0, Math.min(720 - 300, Math.round(mid.y - 150)));
    await sharp(join(out, `${name}.png`)).extract({ left, top, width: 400, height: 300 }).resize(800, 600, { kernel: 'nearest' }).toFile(join(out, `${name}-crop.png`));
    report.kinds = { ...(report.kinds ?? {}), [name]: await page.evaluate(() => window.__strike.markKinds()) };
    console.log(`columnShots: ${name} kinds ${JSON.stringify(report.kinds[name])}`);
    if (timed) { report.shots[name] = await paces(1500); console.log(`columnShots: ${name} ${JSON.stringify(report.shots[name])}`); }
  };
  if (process.env.LIVE) {
    await page.keyboard.press('Space');
    /** The gaps between frames over a drag along the road from the lead's place at T + 1.5 s to T − 6 s (its column's
     * ghosts under it), and the drag held for a shot. */
    const along = async (name, hold) => {
      const ends = await page.evaluate(() => { const a = window.__strike.leadIn(6.5), b = window.__strike.leadIn(-1); return a && b ? [window.__strike.screenOf(a.x, a.y), window.__strike.screenOf(b.x, b.y)] : null; });
      if (!ends || !ends[0] || !ends[1]) { console.log('columnShots: no road on the screen'); return; }
      await page.evaluate(() => { window.__gaps = []; let last = performance.now(); const tick = () => { const n = performance.now(); window.__gaps.push([+(n - last).toFixed(1), +n.toFixed(0)]); last = n; if (window.__gaps.length < 600) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
      await page.mouse.move(ends[0].x, ends[0].y, { steps: 4 });
      await page.mouse.down();
      await page.mouse.move(ends[1].x, ends[1].y, { steps: 25 });
      if (hold) await shot(name, 300, false);
      await page.mouse.up({ button: 'left' });
      const long = await page.evaluate(() => window.__gaps.filter(([g]) => g > 30));
      console.log(`columnShots: ${name} long frames ${JSON.stringify(long)}`);
    };
    await page.evaluate(() => { window.__strike.setMoney(9999); window.__strike.pickType('hog'); });
    await along('live-drag-1', true);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(4000);
    await page.evaluate(() => { window.__strike.setMoney(9999); window.__strike.pickType('hog'); });
    await along('live-drag-2', true);
  } else {
  await shot('off');
  await page.mouse.move(mid.x, mid.y, { steps: 5 });
  await shot('hover');
  await page.mouse.move(ahead.a.x, ahead.a.y, { steps: 5 });
  await page.mouse.down();
  await page.mouse.move(ahead.b.x, ahead.b.y, { steps: 20 });
  await shot('drawing');
  await page.mouse.up();
  await shot('released', 150, false);
  await page.mouse.move(40, 700);
  await shot('after', 1200);
  // Running: the same call hovered while the world moves (the marks' colours undrained).
  await page.keyboard.press('Space');
  await page.mouse.move(mid.x, mid.y, { steps: 5 });
  await shot('live');
  // (A drop: the teams landed and their houses held, the battle run on HELD_MS.)
  // (A drop: its teams under their canopies while the battle runs, three times a few seconds apart.)
  if (PICK !== 'hog' && process.env.GLIDE) {
    await page.mouse.move(20, VH - 20);
    for (const k of [1, 2, 3, 4]) { await shot(`glide-${k}`, Number(process.env.GLIDE) * 1000, k === 2); console.log(`columnShots: para ${JSON.stringify(await page.evaluate(() => ({ drops: window.__strike.paraNow().drops.length, drawn: window.__look?.para })))}`); }
    // (A lost team's chute, staged at the screen's middle: a miss is rare in play.)
    console.log(`columnShots: chute staged ${await page.evaluate(([x, y]) => window.__strike.stageChute(x, y), [VW * 0.36, VH * 0.48])}`);
    await shot('chute', 600, false);
    const at = await page.evaluate(() => { const c = window.__look?.para?.cloth; return c ? window.__strike.screenOf(c[0], -c[2]) : null; });
    console.log(`columnShots: chute drawn ${JSON.stringify(await page.evaluate(() => window.__look?.para))} on the screen at ${JSON.stringify(at)}`);
    if (at) await sharp(join(out, 'chute.png')).extract({ left: Math.max(0, Math.min(VW - 240, Math.round(at.x - 120))), top: Math.max(0, Math.min(VH - 180, Math.round(at.y - 90))), width: 240, height: 180 }).resize(720, 540, { kernel: 'nearest' }).toFile(join(out, 'chute-at.png'));
  }
  // (A drop: the cold side, the camera over the position away from the town, the drop still aimed at the screen's middle.)
  if (PICK !== 'hog' && process.env.COLD) { await page.evaluate(() => window.__strike.lookAtPosition(Number(1400))); await page.mouse.move(VW / 2, VH / 2, { steps: 3 }); await shot('cold', 900); }
  if (PICK !== 'hog') { await page.mouse.move(20, VH - 20); console.log(`columnShots: strikes after the release ${await page.evaluate(() => JSON.stringify({ units: window.__strike.unitsPlaced(), money: window.__strike.money(), order: window.__strike.lastOrder() }))}`); await page.waitForTimeout(Number(process.env.HELD_MS ?? 90000)); console.log(`columnShots: then ${await page.evaluate(() => JSON.stringify({ units: window.__strike.unitsPlaced() }))}`); await shot('held'); }
  }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
process.exit(code);
