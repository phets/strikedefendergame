/**
 * The graphics presets side by side (in the strike video game; the presets' retuning, 2026-12-07: the owner judges each
 * preset's look). The game served by vite, one page a mission, played fast with strikes on the lead column, paused;
 * then for each preset (quality.ts RUNGS, put in live as the graphics panel does, `__strike.setGraphics`, which waits for
 * its pipelines) the game runs a second at x1 (the pause's grey gone) and is shot, then paused again. The world moves
 * about a second between two presets.
 *
 *   node tools/presetShots.mjs <out prefix> [shot ...]   (default: every preset)
 *   shot: <k> (preset k) | <name>:<setting>=<0|1|number>,... (the top preset with changes, e.g. old0:bakedFar=0)
 *
 * Missions: geisa-hold from the battle camera (the opening's), harz-2 from the lead column's (the DAM wave). Writes each
 * shot, `<prefix>-<mission>-p<k>.png`, and two sheets a mission, the presets in a grid two across, each 960x540 with
 * its number: `<prefix>-<mission>-sheet.webp` the whole shots shrunk, `-middle.webp` each shot's middle at its own
 * pixels (at DPR 2, the owner's 4K: the detail he sees). In the environment: `SIZE=WxH` (default 1920x1080), `DPR` (default 1),
 * `MISSION=<id>` that mission only.
 *
 * @module
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [prefix, ...presetArgs] = process.argv.slice(2);
if (!prefix) throw new Error('presetShots: node tools/presetShots.mjs <out prefix> [preset ...]');
const DPR = Number(process.env.DPR ?? 1), [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The missions: how many strikes, stopped at `untilS` of the game's time, and the camera. */
const MISSIONS = { 'geisa-hold': { strikes: 30, untilS: 200, camera: 'start' }, 'harz-2': { strikes: 30, untilS: 300, camera: 'lead' } };
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];

/** A sheet of the shots: two across, each `tileW` x `tileH` (the whole shot shrunk, or with `crop` the shot's middle at
 * its own pixels), its label in its corner. */
async function sheetOf(files, labels, out, crop = false) {
  const tileW = 960, tileH = 540, across = 2, rows = Math.ceil(files.length / across);
  const tiles = await Promise.all(files.map(async (file, k) => {
    const label = Buffer.from(`<svg width="${tileW}" height="${tileH}"><rect x="6" y="6" width="${20 + labels[k].length * 18}" height="42" fill="#000" opacity="0.6"/><text x="16" y="38" font-family="Arial" font-weight="bold" font-size="32" fill="#fff">${labels[k]}</text></svg>`);
    const shot = sharp(file), meta = await shot.metadata();
    const cut = crop ? shot.extract({ left: Math.round((meta.width - tileW) / 2), top: Math.round((meta.height - tileH) / 2), width: tileW, height: tileH }) : shot.resize(tileW, tileH);
    const input = await cut.composite([{ input: label }]).toBuffer();
    return { input, left: (k % across) * tileW, top: Math.floor(k / across) * tileH };
  }));
  await sharp({ create: { width: tileW * across, height: tileH * rows, channels: 3, background: '#111' } }).composite(tiles).webp({ quality: 85 }).toFile(out);
}

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const errors = [];
try {
  for (const [mission, m] of Object.entries(MISSIONS).filter(([id]) => !process.env.MISSION || id === process.env.MISSION)) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${mission}: ${String(e).slice(0, 300)}`));
    await page.goto(`${base}/look/game.html?mission=${mission}&testSpeed=8`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30, null, { timeout: 300000 });
    const start = await page.evaluate(() => window.__strike.cameraNow());
    await page.keyboard.press(']');
    await page.evaluate(async ([n, untilS, types]) => {
      let done = 0, next = 0, k = 0;
      while (done < n && window.__strike.time() < untilS) {
        await new Promise(r => setTimeout(r, 100));
        const t = window.__strike.time();
        if (t < next) continue;
        next = t + 3;
        window.__strike.setMoney(99999);
        if (window.__strike.strikeLead(types[k++ % types.length])) done++;
      }
    }, [m.strikes, m.untilS, TYPES]);
    await page.keyboard.press('[');
    await page.waitForTimeout(3000);
    if (!(await page.evaluate(() => window.__strike.isPaused()))) await page.keyboard.press('KeyP');
    if (m.camera === 'lead') await page.evaluate(() => window.__strike.lookAtLead());
    else await page.evaluate(s => window.__strike.lookFrom(s), start);
    const rungs = await page.evaluate(async () => (await import('/src/render/core/quality.ts')).RUNGS);
    const presetNames = rungs.map((r, k) => r.name ?? `${k}`), presets = rungs.map(r => { const o = { ...r }; delete o.name; return o; });
    // (Each shot a preset, `<k>`, or the top preset with changes, `<name>:<setting>=<0|1|number>,...`.)
    const shots = (presetArgs.length ? presetArgs : presets.map((_, k) => `${k}`)).map(arg => {
      if (/^\d+$/.test(arg)) return { k: arg, label: presetNames[Number(arg)], rung: presets[Number(arg)] };
      const [name, list = ''] = arg.split(':');
      const change = Object.fromEntries(list.split(',').filter(Boolean).map(kv => { const [key, v] = kv.split('='); return [key, v === '1' ? true : v === '0' ? false : Number(v)]; }));
      return { k: name, label: name, rung: { ...presets[0], ...change } };
    });
    const files = [];
    for (const { k, rung } of shots) {
      await page.evaluate(r => window.__strike.setGraphics(r), rung);
      await page.keyboard.press('KeyP');
      await page.waitForTimeout(1000);
      const file = `${prefix}-${mission}-p${k}.png`;
      await page.screenshot({ path: file });
      files.push(file);
      await page.keyboard.press('KeyP');
      await page.waitForTimeout(300);
      console.log(mission, k);
    }
    const labels = shots.map(x => x.label);
    await sheetOf(files, labels, `${prefix}-${mission}-sheet.webp`);
    await sheetOf(files, labels, `${prefix}-${mission}-middle.webp`, true);
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(JSON.stringify(errors));
