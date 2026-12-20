/**
 * The ops room's map over its load (in the strike video game; `?room=ops&live=1`): a shot of the table every half
 * second (every 0.15 s once the world is laid in, its fade) from the first frame until the world has been laid in and faded, each with the table's state (the world's
 * laid state, the relief's raise, the world's fade), headless on the GPU against a running dev server
 * (tools/roomLive.mjs). Run under the heavy queue:
 *
 *   node tools/opsMapLoadShots.mjs <out folder> [origin, default http://localhost:5199/] [extra query]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const out = process.argv[2], origin = process.argv[3] ?? 'http://localhost:5199/', extra = process.argv[4] ?? '';
if (!out) throw new Error('opsMapLoadShots: node tools/opsMapLoadShots.mjs <out folder> [origin] [extra query]');
mkdirSync(out, { recursive: true });
const browser = await launchBrowser([...AWAKE_FLAGS, WEBGPU_FLAG]);
const report = { shots: [], errors: [] };
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  page.on('pageerror', e => report.errors.push(String(e).slice(0, 300)));
  const t0 = Date.now();
  await page.goto(`${origin}look/game.html?opening=off&room=ops&live=1${extra}`, { waitUntil: 'commit', timeout: 180000 });
  let laidFor = 0, k = 0;
  while (Date.now() - t0 < 240000) {
    const s = await page.evaluate(() => ({ ready: !!window.__table?.ready, laid: window.__table?.laid ?? null, laidAt: window.__tableLaidAt ?? null, fade: window.__table?.worldFade ?? null, raise: window.__table?.raise ?? null })).catch(() => null);
    const name = `f${String(k++).padStart(3, '0')}.png`;
    if (s) await page.screenshot({ path: join(out, name) }).catch(() => undefined);
    report.shots.push({ name, s: (Date.now() - t0) / 1000, ...s });
    if (s?.laid === 'world') laidFor++;
    if (laidFor > 8) break;
    await page.waitForTimeout(laidFor ? 150 : 500);
  }
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report.shots.map(q => `${q.name} ${q.s} ${q.ready} ${q.laid} fade ${q.fade} raise ${q.raise}`), null, 1), report.errors);
