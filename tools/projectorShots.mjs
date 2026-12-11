/**
 * The projector look on every ground mark pictured (in the strike video game; src/render/marks/projector.ts): served
 * by vite, headless on the GPU, at 1600 × 900. One
 * group a run, each from the play camera and close, its worst cases on purpose:
 *
 * - `front`: front-1 at `at` s, the zones from the play camera, close on the shared border (red against green), and
 *   low over a slope by a wood (the lens's blur, marks under trees);
 * - `call`: front-1, the HOG's strafe drawn across the enemy's line (bullseyes, the call's strip over the zones), close
 *   and closer (the sheet's flaws in the strip's light);
 * - `rings`: front-1, the HOG picked, from the play camera and close on a live enemy vehicle (its finding ring);
 * - `orders`: front-1, strikes ordered on the lead columns (the passes and orders on their way, the impact's areas);
 * - `drop`: the free battle, the C-130's drop drawn over a free roof (the drop's marks, the field, the edge band);
 * - `position`: the free battle, the position's marks near and from the play camera.
 * - `objective`: front-1, the objective's ring from the play camera, close and closer (its ticks, its flag tag beside it).
 * - `sample`: the free battle, each mark that lies on or points at the ground laid round the position by its own
 *   function (`?marksSample=projector`, src/ui/projectorSample.ts): from the play camera, close, and close on the
 *   marks sized in metres (the hover's ring, the pincer's and the counter's arrows, the edge band);
 * - `rest`: front-1 in play, a missile's target ring and its slots, and a strafe drawn across our own unit (its
 *   warning ring, the call's A and B), each from the play camera and close;
 * - `refused`: geisa-hold, a missile's call over a vehicle under trees (the refusal's mark), from the play camera and close;
 * - `loop`: front-1, close on the border with strikes ordered into it (their impact areas laid), frames for a looping GIF (`loop/NNN.png`).
 *
 *   node tools/projectorShots.mjs <out folder> <group> [at, s, default 70]
 *
 * @module
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const [out, group] = process.argv.slice(2);
const at = Number(process.argv.slice(4).find(a => /^\d+$/.test(a)) ?? 70);
if (!out || !group) throw new Error('projectorShots: node tools/projectorShots.mjs <out> <group> [at]');
mkdirSync(out, { recursive: true });
const tag = `${group}-projector`;
const isFree = group === 'drop' || group === 'position' || group === 'sample';
const { server, origin } = await startVite();
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  const query = isFree ? 'mission=free&cash=20000' : group === 'refused' ? 'mission=geisa-hold' : 'mission=front-1';
  await page.goto(`${origin}look/game.html?${query}${group === 'sample' ? '&marksSample=projector' : ''}&gputime`, { waitUntil: 'load', timeout: 180000 });
  const shot = name => page.screenshot({ path: join(out, `${tag}-${name}.png`) });
  const wait = ms => page.waitForTimeout(ms);
  const when = group === 'drop' ? Math.min(at, 40) : at;
  // (Played at ×4 to the moment, then at ×1.)
  await page.waitForFunction(() => (window.__strike?.time?.() ?? 0) > 1, null, { timeout: 420000, polling: 250 });
  await page.evaluate(() => window.__strike.setSpeed(4));
  await page.waitForFunction(t => (window.__strike?.time?.() ?? 0) >= t, when, { timeout: 420000, polling: 250 });
  await page.evaluate(() => window.__strike.setSpeed(1));
  await page.evaluate(() => window.__strike.setMoney(99999));
  await wait(1000);
  const play = await page.evaluate(() => window.__strike.cameraNow());
  /** A press-drag-hold from `a` to `b` (screen px), a shot named `name` while held, then let go with Escape. */
  const drag = async (a, b, name) => {
    await page.mouse.move(a.x, a.y, { steps: 4 }); await wait(400);
    await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 20 }); await wait(900);
    await shot(name);
    await page.keyboard.press('Escape'); await page.mouse.up(); await wait(300);
  };
  /** The point between the nearest of ours and of theirs, the front's border (null without a front). */
  const border = () => page.evaluate(() => {
    const q = window.__strike.front(); if (!q) return null;
    const ours = q.tanks.filter(t => t.side === 'ours' && t.hp > 0 && !t.isOnRoad), theirs = q.tanks.filter(t => t.side === 'theirs' && t.hp > 0);
    let best = null;
    for (const u of ours) for (const v of theirs) { const d = Math.hypot(u.x - v.x, u.y - v.y); if (!best || d < best.d) best = { d, x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 }; }
    return best;
  });
  /** A strafe across the enemy's line at the screen's place of the line's middle. */
  const strafeAcross = async name => {
    await page.evaluate(() => window.__strike.pickType('hog')); await wait(600);
    // (The enemy's vehicle nearest the frame's middle, clear of the stopwatch and the shelf.)
    const line = await page.evaluate(() => { const pts = window.__strike.lineOnScreen().filter(p => p.x > 250 && p.x < 1250 && p.y > 200 && p.y < 760); pts.sort((p, q) => Math.hypot(p.x - 750, p.y - 450) - Math.hypot(q.x - 750, q.y - 450)); return pts[0] ?? null; });
    const p = line ?? { x: 800, y: 450 };
    await drag({ x: p.x - 90, y: p.y + 20 }, { x: p.x + 90, y: p.y - 20 }, name);
  };
  /** Escape, and once more if it opened the pause's panel (nothing was held to let go of). */
  const letGo = async () => { await page.keyboard.press('Escape'); await wait(300); if (await page.evaluate(() => window.__strike.isPaused())) { await page.keyboard.press('Escape'); await wait(300); } };
  /** The rest's shots at this camera, named `tag`: a missile's target, our own unit under a strafe, a missile's slots. */
  const restShots = async tag => {
    const theirs = () => page.evaluate(() => { const pts = window.__strike.lineOnScreen().filter(p => p.x > 300 && p.x < 1300 && p.y > 200 && p.y < 700); pts.sort((p, q) => Math.hypot(p.x - 800, p.y - 450) - Math.hypot(q.x - 800, q.y - 450)); return pts[0] ?? null; });
    const picked = await page.evaluate(() => { window.__strike.giveHover('cobra', 600); window.__strike.givePicks('cobra', 3); return window.__strike.pickType('cobra'); }); await wait(600);
    const t = await theirs();
    console.log('projectorShots: rest target', tag, picked, JSON.stringify(t));
    if (t) { await page.mouse.move(t.x + 30, t.y + 14, { steps: 4 }); await wait(900); await shot(`${tag}-target`); }
    const own = await page.evaluate(() => { const q = window.__strike.front(); const pts = (q?.tanks ?? []).filter(u => u.side === 'ours' && u.hp > 0 && !u.isOnRoad).map(u => window.__strike.screenOf(u.x, u.y)).filter(p => p && p.x > 300 && p.x < 1300 && p.y > 200 && p.y < 700); pts.sort((p, r) => Math.hypot(p.x - 800, p.y - 450) - Math.hypot(r.x - 800, r.y - 450)); return pts[0] ?? null; });
    await page.evaluate(() => window.__strike.pickType('hog')); await wait(600);
    if (own) await drag({ x: own.x - 80, y: own.y + 16 }, { x: own.x + 50, y: own.y - 10 }, `${tag}-warn`);
    await page.evaluate(() => window.__strike.pickType('cobra')); await wait(600);
    if (t) {
      await page.mouse.move(t.x + 4, t.y + 2, { steps: 4 }); await wait(400);
      await page.mouse.down(); await page.mouse.up(); await wait(300); await page.mouse.move(t.x + 170, t.y + 120, { steps: 4 }); await wait(900); await shot(`${tag}-slots`);
      await letGo();
    }
  };
  if (group === 'front') {
    await shot('play');
    const b = await border();
    if (b) {
      await page.evaluate(c => window.__strike.lookAtPoint(c.x, c.y, 520), b); await wait(1500); await shot('close');
      await page.evaluate(c => window.__strike.lookAtPoint(c.x, c.y, 200), b); await wait(1500); await shot('closer');
      // (Low and across, the slopes and woods on the far side.)
      await page.evaluate(c => window.__strike.lookFrom({ at: { x: c.x, y: c.y }, az: 0.9, el: 0.32, dist: 700 }), b); await wait(1500); await shot('low');
    }
  } else if (group === 'call') {
    await strafeAcross('play');
    const b = await border();
    if (b) {
      await page.evaluate(c => window.__strike.lookAtPoint(c.x, c.y, 480), b); await wait(1500); await strafeAcross('close');
      await page.evaluate(c => window.__strike.lookAtPoint(c.x, c.y, 260), b); await wait(1500); await strafeAcross('closer');
    }
  } else if (group === 'rings') {
    // (The HOG picked; close on a live enemy vehicle: its finding ring as the projector's light, as the front's line.)
    await page.evaluate(() => window.__strike.pickType('hog')); await wait(600);
    await shot('play');
    const v = await page.evaluate(() => window.__strike.front()?.tanks.find(t => t.side === 'theirs' && t.hp > 0) ?? null);
    if (v) for (const d of [320, 160]) { await page.evaluate(([c, k]) => window.__strike.lookAtPoint(c.x, c.y, k), [v, d]); await wait(1500); await shot(`close${d}`); }
  } else if (group === 'orders') {
    for (const t of ['hog', 'viper', 'buff', 'pig']) await page.evaluate(id => window.__strike.strikeLead(id), t);
    await wait(2500); await shot('play');
    await page.evaluate(() => window.__strike.lookAtLead()); await page.evaluate(() => { const c = window.__strike.cameraNow(); window.__strike.lookAtPoint(c.at.x, c.at.y, 520); });
    await wait(1500); await shot('close');
  } else if (group === 'drop') {
    const d = await page.evaluate(() => window.__strike.dropLine());
    await page.evaluate(() => { const c = window.__strike.cameraNow(); window.__strike.lookAtPoint(c.at.x, c.at.y, 420); }); await wait(1500);
    await page.evaluate(() => window.__strike.pickType('c130')); await wait(600);
    const s = await page.evaluate(() => window.__strike.dropSpot());
    if (s) await drag(s.a, s.b, 'close');
    await page.evaluate(c => window.__strike.lookFrom(c), play); await wait(1500);
    const s2 = await page.evaluate(() => window.__strike.dropSpot());
    if (s2) await drag(s2.a, s2.b, 'play'); else await shot('play');
    // (Dragged off the houses: the teams that find no roof, their hollow rings.)
    for (const [k, x, y] of [[1, 230, 640], [2, 1380, 760]]) await drag({ x, y }, { x: x + 90, y: y - 40 }, `nohouse${k}`);
    console.log('projectorShots: drop', !!d, !!s, !!s2);
  } else if (group === 'position') {
    await page.evaluate(() => window.__strike.lookAtPosition(300)); await wait(1500); await shot('close');
    await page.evaluate(c => window.__strike.lookFrom(c), play); await wait(1500); await shot('play');
  } else if (group === 'objective') {
    await shot('play');
    for (const d of [420, 200]) { await page.evaluate(k => window.__strike.lookAtPosition(k), d); await wait(1500); await shot(`close${d}`); }
  } else if (group === 'sample') {
    // (The play camera's own distance and tilt, over the position.)
    await page.evaluate(d => window.__strike.lookAtPosition(d), play.dist); await wait(1500); await shot('play');
    for (const d of [520, 260]) { await page.evaluate(k => window.__strike.lookAtPosition(k), d); await wait(1500); await shot(`close${d}`); }
    const c = await page.evaluate(() => window.__strike.cameraNow().at);
    for (const [name, x, y, d] of [['hover', -420, -330, 560], ['hoveredge', -420, -130, 220], ['cues', 190, -380, 620], ['cuesclose', 500, -260, 260], ['band', -600, 200, 300]]) {
      await page.evaluate(q => window.__strike.lookAtPoint(q[0], q[1], q[2]), [c.x + x, c.y + y, d]); await wait(1500); await shot(name);
    }
  } else if (group === 'rest') {
    await restShots('play');
    const b = await border();
    if (b) { await page.evaluate(c => window.__strike.lookAtPoint(c.x, c.y, 420), b); await wait(1500); await restShots('close'); }
  } else if (group === 'refused') {
    // (A COBRA in hand, the pointer on a vehicle its road has taken under trees: the call refused.)
    await page.evaluate(() => { window.__strike.giveHover('cobra', 600); return window.__strike.pickType('cobra'); });
    await page.waitForFunction(() => !!window.__strike.coveredAt(), null, { timeout: 200000, polling: 500 });
    for (const [name, d] of [['play', play.dist], ['close', 420], ['closer', 200]]) {
      const hid = await page.evaluate(k => { const p = window.__strike.coveredAt(); if (!p) return null; window.__strike.lookAtPoint(p.x, p.y, k); return p; }, d);
      await wait(1500);
      const q = hid && await page.evaluate(() => { const p = window.__strike.coveredAt(); return p ? window.__strike.screenOf(p.x, p.y) : null; });
      console.log('projectorShots: refused', name, JSON.stringify(q));
      if (q) { await page.mouse.move(q.x + 2, q.y + 2, { steps: 4 }); await wait(900); await shot(name); }
    }
  } else if (group === 'loop') {
    // (The orders' group's view: strikes laid on the lead column over the front, their impact areas on the ground.)
    const laid = [];
    for (const t of ['hog', 'viper', 'buff', 'pig']) laid.push(await page.evaluate(id => window.__strike.strikeLead(id), t));
    console.log('projectorShots: loop strikes', laid.join(','));
    await page.evaluate(() => window.__strike.lookAtLead()); await page.evaluate(() => { const c = window.__strike.cameraNow(); window.__strike.lookAtPoint(c.at.x, c.at.y, 520); });
    await wait(1200);
    // (Slowly round the border, so the sheet's flaws are seen held to the picture as the view moves.)
    const c0 = await page.evaluate(() => window.__strike.cameraNow()), dir = join(out, 'loop');
    mkdirSync(dir, { recursive: true });
    for (let k = 0; k < 48; k++) {
      await page.evaluate(([c, t]) => window.__strike.lookFrom({ ...c, az: c.az + Math.sin(t * Math.PI * 2) * 0.12, dist: c.dist * (1 - 0.08 * Math.sin(t * Math.PI)) }), [c0, k / 48]);
      await wait(90);
      await page.screenshot({ path: join(dir, `${String(k).padStart(3, '0')}.png`), clip: { x: 120, y: 110, width: 1138, height: 640 } });
    }
  }
  const stats = await page.evaluate(() => window.__strike.frameStats?.() ?? null).catch(() => null);
  const ms = [];
  for (let k = 0; k < 30; k++) { ms.push(await page.evaluate(() => window.__strike.gpuMs?.() ?? null)); await wait(50); }
  const got = ms.filter(v => typeof v === 'number');
  console.log(`projectorShots: ${tag} gpu ms mean ${(got.reduce((x, y) => x + y, 0) / Math.max(1, got.length)).toFixed(3)} max ${Math.max(...got).toFixed(3)} ${stats ? JSON.stringify(stats) : ''}`);
} finally {
  console.log('projectorShots: page errors', errors.length, errors.slice(0, 6).join(' / '));
  await browser.close();
  await server.close();
}
