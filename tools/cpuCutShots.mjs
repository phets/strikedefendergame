/**
 * The look gate of C3's CPU cut (in the strike video game; the owner's "C3 CPU cut first", 2026-12-07): nothing may
 * change on screen. The game served by vite, one page a mission, played fast with 30 calls on the lead column, paused;
 * then, at that one tick, at each preset, shots with the cut on, off (`__strike.setCpuCut(false)`: the shelf's counters,
 * pips and rails drawn one by one and its lamp's shadow every draw, as before C3), on again and off again, with the
 * money at two sums (the counters' stack full, and part full). For each pair, the share of pixels that differ by more
 * than 8 of 255 in any channel, over the whole screen and over the shelf's strip (the screen's bottom fifth); the same
 * setting shot twice is the noise to compare with. And a side by side of the shelf's strip, cut on above, off below.
 *
 *   node tools/cpuCutShots.mjs <out prefix> [preset ...]   (default presets: 5 0)
 *
 * In the environment: `SIZE=WxH` (default 1920x1080), `DPR` (default 1), `MISSION=<id>` that mission only. Writes
 * `<prefix>-report.json` and the shots.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [prefix, ...presetArgs] = process.argv.slice(2);
if (!prefix) throw new Error('cpuCutShots: node tools/cpuCutShots.mjs <out prefix> [preset ...]');
const presets = (presetArgs.length ? presetArgs : ['5', '0']).map(Number);
const DPR = Number(process.env.DPR ?? 1), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MISSIONS = { 'harz-2': 'lead', 'geisa-hold': 'start' };
const MONEY = [99999, 2350];
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];

/** The share of pixels of two same-size PNGs differing by more than 8 of 255 in any channel, from row `from` (a share
 * of the height) down. */
async function differing(a, b, from = 0) {
  const [p, q] = await Promise.all([a, b].map(f => sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
  const width = p.info.width, start = Math.floor(p.info.height * from) * width * 3;
  let n = 0;
  for (let i = start; i < p.data.length; i += 3) if (Math.abs(p.data[i] - q.data[i]) > 8 || Math.abs(p.data[i + 1] - q.data[i + 1]) > 8 || Math.abs(p.data[i + 2] - q.data[i + 2]) > 8) n++;
  return +(n / ((p.data.length - start) / 3)).toFixed(5);
}

/** The bottom fifth of `a` above `b`'s, into `out`. */
async function stripPair(a, b, out) {
  const meta = await sharp(a).metadata(), top = Math.floor(meta.height * 0.8), height = meta.height - top;
  const cut = f => sharp(f).extract({ left: 0, top, width: meta.width, height }).toBuffer();
  await sharp({ create: { width: meta.width, height: height * 2 + 6, channels: 3, background: '#c00' } })
    .composite([{ input: await cut(a), left: 0, top: 0 }, { input: await cut(b), left: 0, top: height + 6 }]).webp({ quality: 90 }).toFile(out);
}

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { size: `${W}x${H}@${DPR}`, shots: {}, errors: [] };
try {
  for (const [mission, camera] of Object.entries(MISSIONS).filter(([id]) => !process.env.MISSION || id === process.env.MISSION)) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push(`${mission}: ${String(e).slice(0, 300)}`));
    await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8&rung=${presets[0]}`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    const start = await page.evaluate(() => window.__strike.cameraNow());
    await page.keyboard.press(']');
    await page.evaluate(async types => {
      let done = 0, next = 0, k = 0;
      while (done < 30 && window.__strike.time() < 260) {
        await new Promise(r => setTimeout(r, 100));
        const t = window.__strike.time();
        if (t < next) continue;
        next = t + 3;
        window.__strike.setMoney(99999);
        if (window.__strike.strikeLead(types[k++ % types.length])) done++;
      }
    }, TYPES);
    await page.keyboard.press('[');
    await page.waitForTimeout(2000);
    if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('KeyP');
    if (camera === 'lead') await page.evaluate(() => window.__strike.lookAtLead());
    else await page.evaluate(s => window.__strike.lookFrom(s), start);
    const presetsOf = await page.evaluate(async () => (await import('/src/render/core/quality.ts')).RUNGS.map(r => { const o = { ...r }; delete o.name; return o; }));
    for (const k of presets) {
      await page.evaluate(r => window.__strike.setGraphics(r), presetsOf[k]);
      await page.waitForTimeout(3000);
      for (const money of MONEY) {
        await page.evaluate(n => window.__strike.setMoney(n), money);
        // (The counters land one at a time: given time to settle.)
        await page.waitForTimeout(4000);
        const file = name => `${prefix}-${mission}-p${k}-${money}-${name}.png`;
        for (const [name, on] of [['on', true], ['off', false], ['onAgain', true], ['offAgain', false]]) {
          await page.evaluate(v => window.__strike.setCpuCut(v), on);
          await page.waitForTimeout(1200);
          await page.screenshot({ path: file(name) });
        }
        await page.evaluate(() => window.__strike.setCpuCut(true));
        const row = {
          screen: { cut: await differing(file('on'), file('off')), onAgain: await differing(file('on'), file('onAgain')), offAgain: await differing(file('off'), file('offAgain')) },
          shelf: { cut: await differing(file('on'), file('off'), 0.8), onAgain: await differing(file('on'), file('onAgain'), 0.8), offAgain: await differing(file('off'), file('offAgain'), 0.8) },
        };
        await stripPair(file('on'), file('off'), `${prefix}-${mission}-p${k}-${money}-shelf.webp`);
        report.shots[`${mission} p${k} $${money}`] = row;
        console.log(mission, `p${k}`, money, JSON.stringify(row));
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(`${prefix}-report.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
