/**
 * The wall's screen sampled sharp (in the strike video game; the art director, 2026-12-14: thin red felt-tip strokes
 * read salmon at 1366x768): headless on the GPU, the full frames of the wall's sheets, for 1:1 crops before and after a
 * change to the board's sampling (src/ui/board/whiteboard.ts):
 *
 * - `border.png`: the table, BORDER's briefing down (its red arrows, its typed lines), START the keys' choice;
 * - `change-NN.png`: a slide change from BORDER to the next briefing (a digit) at a tenth of its speed, a frame every
 *   150 ms and a screenshot's time (the slide moving across the screen: shimmer, crawling edges);
 * - `title.png`: the opening held on POINT ALPHA 1985, typed out;
 * - `esc.png`, `result.png`: geisa-south's battle, the ESC menu up; a won result staged.
 *
 *   node tools/wallSharpShots.mjs <out folder> [WxH, 1366x768]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2], [W, H] = (process.argv[3] ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('wallSharpShots: node tools/wallSharpShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
/** Every Geisa mission won (every briefing reachable). */
const SEEDED = { version: 1, currency: 690, unlocked: ['hog', 'light', 'viper', 'heavy'], missions: Object.fromEntries(['geisa-hold', 'geisa-nw', 'geisa-south', 'geisa-town'].map(id => [id, { won: true, stars: [true, true, false], bestKills: 900, bestS: 692 }])) };
/** The opening's title held typed out (wallIntroShots.mjs's `09-full`). */
const TITLE_AT = 6.5, TRACE_S = 1.6, FULL = TITLE_AT + TRACE_S + 0.5 - 0.2;

const { server, origin } = await startVite({ port: 5427, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [];
/** A page of `size` at `path`, the save seeded. */
const pageAt = async path => {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('strikedefender.progress.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, SEEDED);
  await page.goto(`${origin}look/game.html${path}`, { waitUntil: 'commit', timeout: 180000 });
  return page;
};
const shot = async (page, name) => { writeFileSync(join(out, `${name}.png`), await page.screenshot()); console.log(`wallSharpShots: ${name}`); };
try {
  // The opening's title (CHANGE_ONLY=1: the slide change alone).
  let page = process.env.CHANGE_ONLY ? null : await pageAt('');
  if (page) {
    await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table', null, { timeout: 280000, polling: 250 });
    await page.evaluate(t => window.__table.holdOpening(t, 1, true), FULL);
    await page.waitForTimeout(900);
    await shot(page, 'title');
    await page.close();
  }
  // The table: BORDER's briefing, then a slide change to the next in slow motion.
  page = await pageAt('?opening=off');
  await page.waitForFunction(() => window.__table?.ready && window.__table?.view === 'table' && window.__brief, null, { timeout: 240000 });
  await page.waitForFunction(() => !window.__brief.warming(), null, { timeout: 120000 });
  await page.click('[data-mission="geisa-hold"]', { force: true });
  await page.waitForFunction(() => window.__brief.shown() === 'geisa-hold' && window.__brief.isLive(), null, { timeout: 60000 });
  await page.mouse.move(2, 2);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(900);
  await shot(page, 'border');
  await page.evaluate(() => window.__board.slow(0.1));
  await page.keyboard.press('2');
  for (let k = 0; k < 12; k++) { await shot(page, `change-${String(k).padStart(2, '0')}`); await page.waitForTimeout(150); }
  await page.evaluate(() => window.__board.slow(1));
  await page.close();
  // The battle: the ESC menu, then a won result staged.
  page = process.env.CHANGE_ONLY ? null : await pageAt('?mission=geisa-south');
  if (page) {
    await page.waitForFunction(() => (window.__strike?.frames?.() ?? 0) > 60, null, { timeout: 300000, polling: 250 });
    await page.waitForTimeout(3500);
    await page.mouse.move(W - 5, H / 2);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__board?.kind() === 'pause' && window.__board.isLive(), null, { timeout: 30000, polling: 50 });
    await page.waitForTimeout(800);
    await shot(page, 'esc');
    await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
    await page.evaluate(() => window.__board.result({
      chapter: 'geisa', n: 3, name: 'South Bridge', time: 412, won: true, conditions: [], stars: [true, true, false], pay: 350, currency: 1450, next: 'geisa-town',
      starViews: [
        { id: 'win', picto: 'hold', label: 'HOLD', target: 'TO END', now: '', state: 'met' },
        { id: 'noLoss', picto: 'cond-aircraft', label: 'NO LOSS', target: '0 LOST', now: '0', state: 'met' },
        { id: 'aaQuick', picto: 'cond-airdefence', label: 'AA DOWN', target: '≤ 90 s', now: '124 s', state: 'failed' },
      ],
    }));
    await page.waitForFunction(() => window.__board?.kind() === 'result' && window.__board.isLive(), null, { timeout: 30000, polling: 50 });
    await page.waitForTimeout(2200);
    await shot(page, 'result');
    await page.close();
  }
} finally {
  if (errors.length) console.log(`wallSharpShots: page errors:\n  ${errors.join('\n  ')}`);
  await browser.close();
  await server.close();
}
