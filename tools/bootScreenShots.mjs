/**
 * The page's boot screen shot as it loads (in the strike video game; the owner, 2026-12-17: the old green LED loading
 * screen gone everywhere, the olive screen the only one; since 2026-12-20 the intro, src/ui/intro/introScreen.ts): the look's one file opened cold
 * headless with `query` (none: the sand table's start; `mission=geisa-hold`: the try-out link, and what a mission's
 * AGAIN reloads), a frame every `STEP_MS` while a boot screen is up, and the frame after it went. Also `boot.json`: each
 * frame's time, which screen was up (`olive`, `led`: the old `#loading`, or none), the olive's line (shown, share).
 *
 *   node tools/bootScreenShots.mjs <out folder> [query] [WxH, 1366x768]   (PREBUILT=1: dist/'s file as it is)
 *
 * Through the heavy queue. Only the boot frames are kept: the shots stop at the first frame after the screens went.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser } from './lib/lookPage.mjs';

const out = process.argv[2], query = process.argv[3] ?? '', [W, H] = (process.argv[4] ?? '1366x768').split('x').map(Number);
if (!out) throw new Error('bootScreenShots: node tools/bootScreenShots.mjs <out folder> [query] [WxH]');
mkdirSync(out, { recursive: true });
if (process.env.PREBUILT !== '1') execFileSync('node', ['tools/lookGame.mjs'], { stdio: ['ignore', 'ignore', 'inherit'] });
const file = resolve('dist/strikedefendergame-look.html');
if (!existsSync(file)) throw new Error(`bootScreenShots: no ${file}`);
/** A frame's spacing while a boot screen is up, ms; the longest the page is watched, ms. */
const STEP_MS = 1500, LONGEST_MS = 150000;

const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const result = { query, errors: [], frames: [], sawLed: false };
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { result.errors.push(String(e).slice(0, 300)); });
  await page.goto(`${pathToFileURL(file).href}${query ? `?${query}` : ''}`, { waitUntil: 'commit', timeout: 180000 });
  const t0 = Date.now();
  let seen = false;
  for (let k = 0; Date.now() - t0 < LONGEST_MS; k++) {
    await page.waitForTimeout(seen ? STEP_MS : 100);
    const s = await page.evaluate(() => {
      const shown = el => !!el && el.getClientRects().length > 0 && Number(getComputedStyle(el).opacity) > 0;
      const olive = document.getElementById('splash'), led = document.getElementById('loading'), bar = olive?.querySelector('i');
      return { at: Math.round(performance.now()), olive: shown(olive), led: shown(led), bar: bar ? { opacity: Number(getComputedStyle(bar).opacity), done: Number(getComputedStyle(olive).getPropertyValue('--done') || bar.style.getPropertyValue('--done') || 0) } : null };
    }).catch(() => null);
    // (Before the page's start has been parsed nothing is up yet: frames only from the first screen seen.)
    if (!s || (!seen && !s.olive && !s.led)) continue;
    seen = true;
    const name = `${String(k).padStart(2, '0')}-${s.olive ? 'olive' : s.led ? 'led' : 'none'}`;
    writeFileSync(join(out, `${name}.png`), await page.screenshot());
    result.frames.push({ name, ...s });
    if (s.led) result.sawLed = true;
    if (!s.olive && !s.led) break;
  }
  console.log(`bootScreenShots ${query || '(cold)'}: ${result.frames.map(f => `${f.name}@${(f.at / 1000).toFixed(1)}s${f.bar ? ` bar ${f.bar.opacity.toFixed(1)}/${f.bar.done.toFixed(2)}` : ''}`).join(', ')}; led seen: ${result.sawLed}`);
  if (result.sawLed) code = 1;
} catch (e) { console.error(`bootScreenShots: ${e?.stack ?? e}`); code = 1; }
finally {
  writeFileSync(join(out, 'boot.json'), JSON.stringify(result, null, 1));
  await browser.close();
}
process.exit(code);
