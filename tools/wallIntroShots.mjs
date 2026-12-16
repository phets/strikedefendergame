/**
 * The opening on the wall and the wall's map menu (in the strike video game; the owner, 2026-12-12: "Open on the wall",
 * "Map choice will be controlled from a menu on the wall"; src/ui/table/tableOpening.ts, src/ui/board): the game's page
 * from its start, headless on the GPU, and shot:
 *
 * - `opening-strip.png` (and each beat in `opening/`): its first row the live opening of the cold page as it plays
 *   (`live-*`: FEZ GAMES in, on and going out, the title in, with the faces and the loading as a first visit has them);
 *   then the opening held at its beats on its own clock (`__table.holdOpening`): FEZ GAMES on the wall's screen, POINT ALPHA 1985, the loading sheet ticked as the loading goes (src/ui/table/loadingSheet.ts), the
 *   slide off, the camera down from the wall to the case, the latches, the lid, the chooser;
 * - `maps.png`, `maps-hover.png`: CHAPTERS, the map's menu on the wall (Escape in the case room, then CHAPTERS on the
 *   ESC menu's list), a chapter hovered;
 * - `switch-strip.png`, `switched.png`: another open chapter chosen, its map loaded with the camera up at the wall, the
 *   camera down to the case, the new map's mission slide on (frames about 400 ms apart).
 *
 * Also `report.json`: the live opening's worst frame gaps by part (as tools/caseChooserShots.mjs measures them).
 *
 *   node tools/wallIntroShots.mjs <out folder> [WxH, 1366x768]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('wallIntroShots: node tools/wallIntroShots.mjs <out folder> [WxH]');
mkdirSync(join(out, 'opening'), { recursive: true });
/** Every Geisa mission won with every star (the next chapter open, for the menu's switch), money to spend. */
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: Object.fromEntries(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'].map(id => [id, { won: true, stars: [true, true, true], bestKills: 900 }])) };
/** The title frame (openingTimeline.ts TITLE_AT), the tracing (TRACE_S), when a held, done loading's case starts its
 * closing (after the tracing and the full hold), and the closing's beats: the slide off, the camera down from the wall,
 * the latches, the lid. */
const TITLE_AT = 6.5, TRACE_S = 1.6, FROM = TITLE_AT + TRACE_S + 0.5;
/** The opening's held beats: name, clock (s), the loading's share, whether it is done. */
const BEATS = [
  ['00-wall', 0.2, 0, false], ['01-logo-in', 1.05, 0, false], ['02-logo-on', 2.6, 0, false], ['03-logo-out', 3.7, 0, false],
  ['04-case-drops', 4.45, 0, false], ['05-title-in', 5.9, 0, false], ['06-title', TITLE_AT + TRACE_S - 0.1, 0, false], ['07-sheet-50', 12, 0.5, false],
  ['08-sheet-70', 12, 0.7, false], ['09-full', FROM - 0.2, 1, true], ['10-slide-off', FROM + 0.3, 1, true], ['11-down-half', FROM + 0.9, 1, true],
  ['12-down', FROM + 1.35, 1, true], ['13-latches', FROM + 1.7, 1, true], ['14-lid', FROM + 2.4, 1, true], ['15-chooser', FROM + 3.4, 1, true],
];
/** The live opening's shots from the cold page (name, clock s): the logo pushed in, on, going out; the title in. */
const LIVE = [['live-0-logo-in', 1.2], ['live-1-logo-on', 2.4], ['live-2-logo-out', 3.5], ['live-3-title-in', 6.2]];

/** `frames` (screenshots) laid as a strip, `cols` across, at a third of their size, into `file`. */
async function stripOf(frames, cols, file) {
  const tw = Math.round(W / 3), th = Math.round(H / 3), rows = Math.ceil(frames.length / cols);
  const tiles = await Promise.all(frames.map(f => sharp(f).resize(tw, th).toBuffer()));
  await sharp({ create: { width: cols * tw + (cols - 1) * 4, height: rows * th + (rows - 1) * 4, channels: 3, background: '#111' } })
    .composite(tiles.map((t, k) => ({ input: t, left: (k % cols) * (tw + 4), top: Math.floor(k / cols) * (th + 4) }))).png().toFile(file);
}

const { server, origin } = await startVite({ port: 5421, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const report = { errors: [], shots: [], measures: {} };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) report.errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, SEEDED);
  await page.addInitScript(() => {
    const gaps = window.__gaps = []; let last = performance.now();
    const tick = now => {
      const o = window.__table?.opening, view = window.__table?.view;
      const part = !o || window.__tableShownAt === undefined ? 'olive' : view === 'table' ? 'chooser' : o.title || o.still ? 'still' : 'moving';
      gaps.push([Math.round(now - last), part, o ? +o.t.toFixed(2) : -1]); last = now;
      if (gaps.length < 20000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await page.goto(`${origin}look/game.html`, { waitUntil: 'commit', timeout: 180000 });
  // The live opening from a cold page (fresh browser, no cache: the faces and the loading as the owner gets them), shot
  // as it plays at its beats: FEZ GAMES pushed in and on, the title in.
  const liveShots = [];
  for (const [name, t] of LIVE) {
    // (Its own clock once the screen is shown: before that the later beats are drawn once behind the olive screen.)
    await page.waitForFunction(at => window.__tableShownAt !== undefined && (window.__table?.opening?.t ?? -1) >= at, t, { timeout: 280000, polling: 'raf' });
    const png = await page.screenshot(), was = await page.evaluate(() => window.__table?.opening?.t ?? -1);
    liveShots.push(png); writeFileSync(join(out, 'opening', `${name}.png`), png);
    report.measures[`live ${name}`] = +was.toFixed(2);
  }
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 280000, polling: 250 });
  report.measures.openS = (Date.now() - t0) / 1000;
  const gaps = await page.evaluate(() => window.__gaps), worst = {};
  for (const [g, part] of gaps) worst[part] = Math.max(worst[part] ?? 0, g);
  report.measures.worstGapMs = worst;
  report.measures.movingOver17 = gaps.filter(([g, part]) => part === 'moving' && g > 17).map(([g, , t]) => `${g} ms at t ${t}`);
  console.log('wallIntroShots: opened', JSON.stringify(report.measures.worstGapMs));
  // The opening, held at its beats.
  const frames = [];
  for (const [name, t, share, isDone] of BEATS) {
    await page.evaluate(([a, b, c]) => window.__table.holdOpening(a, b, c), [t, share, isDone]);
    await page.waitForTimeout(700);
    const png = await page.screenshot();
    frames.push(png); writeFileSync(join(out, 'opening', `${name}.png`), png);
  }
  await stripOf([...liveShots, ...frames], 4, join(out, 'opening-strip.png')); report.shots.push('opening-strip');
  console.log('wallIntroShots: opening-strip');
  await page.evaluate(() => window.__table.holdOpening(null));
  await page.waitForFunction(() => window.__table.view === 'table', null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  // The map's menu on the wall.
  const live = () => page.waitForFunction(() => window.__board?.kind() === 'pause' && window.__board.isLive(), null, { timeout: 20000, polling: 50 });
  await page.keyboard.press('Escape');
  await live();
  const chapters = await page.evaluate(() => window.__board.centreOf('chapters'));
  await page.mouse.click(chapters.x, chapters.y);
  await live(); await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'maps.png') }); report.shots.push('maps');
  const words = await page.evaluate(() => [...document.querySelectorAll('.board-presses [data-do^="map:"]')].map(el => el.dataset.do));
  report.measures.mapWords = words;
  const other = words.find((_, k) => k > 0) ?? words[0];
  if (other) {
    const c = await page.evaluate(id => window.__board.centreOf(id), other);
    await page.mouse.move(c.x, c.y, { steps: 5 }); await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, 'maps-hover.png') }); report.shots.push('maps-hover');
    // The switch: a frame each 400 ms until the case is the chooser's again.
    await page.mouse.click(c.x, c.y);
    const sw = [];
    for (let k = 0; k < 40; k++) {
      sw.push(await page.screenshot());
      await page.waitForTimeout(400);
      if (k > 3 && await page.evaluate(() => window.__table.view === 'table' && window.__board?.kind() === null)) break;
    }
    await stripOf(sw.length > 20 ? sw.filter((_, k) => k % Math.ceil(sw.length / 20) === 0 || k === sw.length - 1) : sw, 5, join(out, 'switch-strip.png')); report.shots.push('switch-strip');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, 'switched.png') }); report.shots.push('switched');
    report.measures.switchedTo = other;
  }
  console.log('wallIntroShots: maps and switch', JSON.stringify(words));
} catch (e) { console.error(`wallIntroShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`wallIntroShots: errors ${report.errors.length}`, report.errors.slice(0, 4).join(' / '));
  await browser.close();
  await server.close();
}
process.exit(code);
