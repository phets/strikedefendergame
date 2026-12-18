/**
 * The ops room's opening on the loading sheet, one key frame (in the strike video game; the ops-room main screen,
 * `?room=ops`; the owner, 2026-12-18: no pen's shadow on the sheet, no bright rim round the plotting board): the look's
 * game page served by Vite, headless on the GPU, shot at 1920 x 1080 once the first cell is ticked and the left
 * screen's lamp alone is on (`opening-sheet-1920x1080.png`), with the sheet and the plotting board cut out at twice
 * their size, the board four times as bright (`opening-sheet-close.png`: the dark room's faint light made readable); the
 * opening's state at the shot in report.json. Run under the heavy queue:
 *
 *   node tools/opsSheetFrameShots.mjs <out folder>
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('opsSheetFrameShots: node tools/opsSheetFrameShots.mjs <out folder>');
mkdirSync(out, { recursive: true });
const { server, origin } = await startVite({ port: 5434, hmr: false });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const errors = [], report = { errors };
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(`${origin}look/game.html?room=ops`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => { const o = window.__table?.opening; return o && o.ink >= 1 && o.ink < 6 && o.lamps?.table === 0; }, null, { timeout: 240000, polling: 100 });
  await page.waitForTimeout(300);
  const full = join(out, 'opening-sheet-1920x1080.png');
  await page.screenshot({ path: full });
  report.opening = await page.evaluate(() => window.__table.opening);
  const cut = async (left, top, width, height, gain) => sharp(full).extract({ left, top, width, height }).resize(width * 2, height * 2).linear(gain, 0).toBuffer();
  const [sheet, board] = await Promise.all([cut(120, 70, 500, 360, 1), cut(1330, 80, 590, 620, 4)]);
  await sharp({ create: { width: 1000 + 1180 + 8, height: 1240, channels: 3, background: '#000' } })
    .composite([{ input: sheet, left: 0, top: 0 }, { input: board, left: 1008, top: 0 }]).png().toFile(join(out, 'opening-sheet-close.png'));
} catch (e) {
  errors.push(String(e).slice(0, 300));
  process.exitCode = 1;
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
}
