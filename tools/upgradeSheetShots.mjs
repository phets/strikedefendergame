/**
 * The HOG's upgrade sheet at the table (in the strike video game; the owner, 2026-12-14, "HOG only first";
 * src/ui/board/upgradeLayout.ts, src/ui/table/tableUpgrades.ts), played headless on the GPU and shot from the case room
 * (no battle frame). A save with Geisa's first mission won and 1 490 in funds, nothing bought:
 *
 * - `esc-map.png`: the table's ESC list, UPGRADES after RESUME.
 * - `hog-open.png`, `hog-open-1to1.png`: the sheet as UPGRADES opens it (+1 RUN in view, BUY 400).
 * - `hog-bought.png`: +1 RUN bought (ticked, the funds 1 090).
 * - `hog-long-run.png`, `hog-long-run-1to1.png`: LONG RUN in view (its drawing's 150 M and 250 M typed).
 * - `hog-refit.png`: LONG RUN bought, path B closed, +1 RUN (path B) in view: REFIT 500.
 * - `hog-quick-rearm.png`: QUICK REARM in view, nothing to have.
 * - `hog-poor.png`: a save with 300 in funds: BUY 400 struck through.
 * - `room.json`: the progress saved after the purchases, and Escape: the list again, then the screen rolled up.
 *
 *   node tools/upgradeSheetShots.mjs <out folder> [WxH, 1366x768]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, launchBrowser, seedSave, startVite, wonSave } from './lib/lookPage.mjs';

const [out, size = '1366x768'] = process.argv.slice(2), [VW, VH] = size.split('x').map(Number);
if (!out) throw new Error('upgradeSheetShots: node tools/upgradeSheetShots.mjs <out folder> [WxH]');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
const report = { shots: [], errors: [], checks: {} };
let code = 0;

/** The case room on the table with `save`, open at once. */
async function roomPage(save) {
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on('pageerror', e => { report.errors.push(String(e).slice(0, 300)); code = 1; });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(`console: ${m.text().slice(0, 300)}`); });
  await seedSave(page, save);
  await page.goto(`${origin}look/game.html?table`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__table?.ready && window.__table.view === 'table', null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(1500);
  return page;
}
const live = page => page.waitForFunction(() => window.__board?.isLive(), null, { timeout: 20000, polling: 30 });
/** Word `id` on the sheet up pressed, the pointer then put aside. */
async function press(page, id) {
  const c = await page.evaluate(i => window.__board.centreOf(i), id);
  if (!c) throw new Error(`upgradeSheetShots: no word ${id} on the sheet`);
  await page.mouse.click(c.x, c.y);
  await page.mouse.move(VW - 4, VH - 4);
  await live(page); await page.waitForTimeout(500);
}
const shot = async (page, name, clip) => { await page.screenshot({ path: join(out, `${name}.png`), ...(clip ? { clip } : {}) }); report.shots.push(name); console.log(`upgradeSheetShots: ${name}`); };
/** The page's box round the whole slide, whole px, inside the view (1:1: the screen's own pixels). */
async function sheetBox(page) {
  const a = await page.evaluate(() => window.__board.pageOf(-0.02, -0.03)), b = await page.evaluate(() => window.__board.pageOf(1.02, 1.03));
  const x = Math.max(0, Math.floor(a.x)), y = Math.max(0, Math.floor(a.y));
  return { x, y, width: Math.min(VW - x, Math.ceil(b.x - a.x)), height: Math.min(VH - y, Math.ceil(b.y - a.y)) };
}
const progress = page => page.evaluate(() => JSON.parse(localStorage.getItem('strikedefender.progress.v1') ?? 'null'));

try {
  const page = await roomPage(wonSave(['geisa-hold'], { currency: 1490 }));
  await page.keyboard.press('Escape');
  await live(page); await page.waitForTimeout(500);
  await shot(page, 'esc-map');
  await press(page, 'upgrades');
  await page.waitForTimeout(500);
  await shot(page, 'hog-open'); await shot(page, 'hog-open-1to1', await sheetBox(page));
  await press(page, 'buy'); await shot(page, 'hog-bought');
  await press(page, 'node:hog-long-run'); await shot(page, 'hog-long-run'); await shot(page, 'hog-long-run-1to1', await sheetBox(page));
  await press(page, 'buy');
  await press(page, 'node:hog-third-run'); await shot(page, 'hog-refit');
  await press(page, 'node:hog-quick-rearm'); await shot(page, 'hog-quick-rearm');
  report.checks.saved = (await progress(page))?.trees ?? null;
  report.checks.funds = (await progress(page))?.currency ?? null;
  await page.keyboard.press('Escape'); await live(page); await page.waitForTimeout(300);
  report.checks.backToList = await page.evaluate(() => !!window.__board.centreOf('upgrades'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
  report.checks.closed = await page.evaluate(() => window.__board.kind());
  await page.close();
  const poor = await roomPage(wonSave(['geisa-hold'], { currency: 300 }));
  await poor.keyboard.press('Escape'); await live(poor); await poor.waitForTimeout(400);
  await press(poor, 'upgrades');
  await shot(poor, 'hog-poor');
  report.checks.poorHasBuy = await poor.evaluate(() => !!window.__board.centreOf('buy'));
  await poor.close();
} catch (e) { console.error(`upgradeSheetShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'room.json'), JSON.stringify(report, null, 2));
  console.log(`upgradeSheetShots: errors ${report.errors.length}`, report.errors.slice(0, 4).join(' / '), JSON.stringify(report.checks));
  await browser.close();
  await server.close();
}
process.exit(code);
