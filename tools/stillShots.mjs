/**
 * The look gate of still matrices (in the strike video game; C2 of the graphics plan, 2026-12-06): nothing may change
 * on screen. The game served by vite, one page a mission, played fast with strikes on the lead column; then, each
 * paused at one tick, a shot with still matrices held (the change) and one with them let move (`__strike.
 * setStillMatrices(false)`, as before), and the share of pixels that differ by more than 8 of 255 in any channel:
 *   - `view`: the mission's camera (geisa-hold: the opening's battle camera; harz-2: the lead column's, the DAM wave);
 *   - `falling`: a house brought down (the rules' own hurtBuildings) 1.2 s into its fall, from 80 m;
 *   - `settled`: the same house's pile 14 s on, its pieces settled (held still from then on);
 *   - `flying`: an aircraft on its pass, from PLANE_M, tilted PLANE_EL; `wreck`: the same aircraft a second after it is shot down.
 * And `motion-<k>`: the fall shot every half second, held, so the falling pieces are seen moving.
 *
 * `SWITCH=skipEmpty` in the environment: the same gate for fewer draws (C2's second step): `held` the empty instanced
 * meshes passed over, `moving` drawn as three does (`__strike.setSkipEmpty`).
 *
 *   node tools/stillShots.mjs <out prefix> [dpr, 1]
 *
 * Writes `<prefix>-<mission>-<shot>-{held,moving}.png` and `<prefix>-report.json`.
 *
 * @module
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createServer } from 'vite';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG, launchBrowser } from './lib/lookPage.mjs';

const [prefix, dprArg = '1'] = process.argv.slice(2);
if (!prefix) throw new Error('stillShots: node tools/stillShots.mjs <out prefix> [dpr]');
const DPR = Number(dprArg), W = 1920, H = 1080;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MISSIONS = { 'geisa-hold': { strikes: 12, untilS: 150, camera: 'start' }, 'harz-2': { strikes: 12, untilS: 250, camera: 'lead' } };
/** The change's switch on the hook: still matrices (the default) or the empty instanced meshes passed over. */
const SWITCH = process.env.SWITCH === 'skipEmpty' ? 'setSkipEmpty' : 'setStillMatrices';
const TYPES = ['pig', 'buff', 'hog', 'viper', 'heavy', 'light'];
/** How far the camera stands from an aircraft's ground point, m (it flies some 150 m up). */
const PLANE_M = Number(process.env.PLANE_M ?? 400);
/** The camera's tilt over it then (low, so the aircraft above its ground point is in the picture). */
const PLANE_EL = Number(process.env.PLANE_EL ?? 0.3);

/** The share of pixels of two same-size PNGs differing by more than 8 of 255 in any channel. */
async function differing(a, b) {
  const [p, q] = await Promise.all([a, b].map(f => sharp(f).removeAlpha().raw().toBuffer()));
  let n = 0;
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - q[i]) > 8 || Math.abs(p[i + 1] - q[i + 1]) > 8 || Math.abs(p[i + 2] - q[i + 2]) > 8) n++;
  return +(n / (p.length / 3)).toFixed(5);
}

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: 0, host: '127.0.0.1', fs: { strict: false } } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG, WEBGPU_FLAG]);
const report = { size: `${W}x${H}@${DPR}`, shots: {}, errors: [] };
try {
  for (const [mission, m] of Object.entries(MISSIONS).filter(([id]) => !process.env.MISSION || id === process.env.MISSION)) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push(`${mission}: ${String(e).slice(0, 300)}`));
    page.on('console', msg => { if (msg.type() === 'error') report.errors.push(`${mission} console: ${msg.text().slice(0, 300)}`); });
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
    await page.keyboard.press('BracketLeft');
    const pause = async on => { if ((await page.evaluate(() => window.__strike.isPaused())) !== on) await page.keyboard.press('KeyP'); };
    /** Paused here: a shot held, then let move, then held again, and their difference. */
    const pair = async name => {
      await pause(true);
      await page.mouse.move(W - 4, 4);
      await page.waitForTimeout(1500);
      const file = kind => `${prefix}-${mission}-${name}-${kind}.png`;
      await page.screenshot({ path: file('held') });
      await page.evaluate(sw => window.__strike[sw](false), SWITCH);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: file('moving') });
      await page.evaluate(sw => window.__strike[sw](true), SWITCH);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: file('again') });
      const census = await page.evaluate(() => window.__strike.matrixCensus());
      report.shots[`${mission} ${name}`] = { time: await page.evaluate(() => +window.__strike.time().toFixed(2)), differing: await differing(file('held'), file('moving')), heldAgain: await differing(file('held'), file('again')), ...census };
      console.log(mission, name, JSON.stringify(report.shots[`${mission} ${name}`]));
    };
    await pause(true);
    if (m.camera === 'lead') await page.evaluate(() => window.__strike.lookAtLead()); else await page.evaluate(s => window.__strike.lookFrom(s), start);
    await pair('view');
    // A house brought down near the camera's middle, seen from 80 m: mid-fall, moving, settled.
    const house = await page.evaluate(() => { const c = window.__strike.cameraNow().at; return window.__strike.buildingsNear(c.x, c.y, 1)[0]; });
    if (house) {
      await page.evaluate(b => window.__strike.lookFrom({ at: { x: b.x, y: b.y }, az: 0.6, el: 0.7, dist: 80 }), house);
      await page.waitForTimeout(1500);
      await page.evaluate(b => window.__strike.bringDown(b.x, b.y, 1), house);
      await pause(false);
      await page.waitForTimeout(1200);
      await pair('falling');
      await pause(false);
      for (let k = 0; k < 6; k++) { await page.waitForTimeout(500); await page.screenshot({ path: `${prefix}-${mission}-motion-${k}.png` }); }
      await page.waitForTimeout(11000);
      await pair('settled');
    }
    // An aircraft on its pass, then shot down: its wreck falling.
    await page.evaluate(types => { window.__strike.setMoney(99999); return types.some(t => window.__strike.strikeLead(t)); }, ['hog', 'viper', 'pig']);
    await pause(false);
    const seen = await page.waitForFunction(d => window.__strike.lookAtPlane(d), PLANE_M, { timeout: 60000, polling: 200 }).then(() => true, () => false);
    if (seen) {
      await page.waitForTimeout(400);
      await pause(true);
      await page.evaluate(([d, el]) => { window.__strike.lookAtPlane(d); window.__strike.lookFrom({ ...window.__strike.cameraNow(), el }); }, [PLANE_M, PLANE_EL]);
      await pair('flying');
      await page.evaluate(() => { window.__strike.shootDown(0); window.__strike.shootDown(1); });
      await pause(false);
      await page.waitForTimeout(1000);
      await pause(true);
      await page.evaluate(([d, el]) => { window.__strike.lookAtPlane(d); window.__strike.lookFrom({ ...window.__strike.cameraNow(), el }); }, [PLANE_M, PLANE_EL]);
      await pair('wreck');
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(`${prefix}-report.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.errors));
