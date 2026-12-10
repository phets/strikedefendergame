/**
 * The table kit's mock-ups pictured (in the strike video game; src/ui/kit/kitLook.ts): front-1 served by vite,
 * headless on the GPU, once per look. Each page: (with `--loop`) six seconds of the battle running at ×4 from the play
 * camera, saved as frames for a loop; then at `at` s (running at ×1; `--paused`: paused), the HOG picked, the pointer over the enemy's line and a
 * strafe drawn across it (as tools/aimLineShot.mjs): `<look>-play.png`; then a close view (`front`: on the shared
 * border; `call`: the strafe drawn again from near; `flag`: the post): `<look>-close.png`.
 *
 *   node tools/kitShots.mjs <out folder> <group: front|call|flag> <looks, e.g. screen,pencil> [--loop] [at, s, default 70]
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AWAKE_FLAGS, COVERED_AWAKE_FLAG, launchBrowser, startVite } from './lib/lookPage.mjs';

const [out, group, list] = process.argv.slice(2), isLoop = process.argv.includes('--loop');
const at = Number(process.argv.slice(5).find(a => /^\d+$/.test(a)) ?? 70);
if (!out || !group || !list) throw new Error('kitShots: node tools/kitShots.mjs <out> <front|call|flag> <looks> [--loop] [at]');
mkdirSync(out, { recursive: true });
const FLAG = { front: 'frontlook', call: 'calllook', flag: 'flaglook' }[group];
const { server, origin } = await startVite();
const browser = await launchBrowser([...AWAKE_FLAGS, COVERED_AWAKE_FLAG]);
const errors = [];
/** One look's pictures. */
async function shoot(look) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', e => errors.push(`${look}: ${String(e).slice(0, 300)}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${look}: ${m.text().slice(0, 300)}`); });
  await page.goto(`${origin}look/game.html?mission=front-1&gputime&${FLAG}=${look}`, { waitUntil: 'load', timeout: 180000 });
  const time = () => page.evaluate(() => window.__strike.time());
  if (isLoop) {
    // (The loop: the battle running at ×4 from the play camera, a frame as often as the page gives one, for 6 s.)
    await page.waitForFunction(t => (window.__strike?.time?.() ?? 0) >= t && !!window.__strike.front(), at - 34, { timeout: 420000, polling: 250 });
    await page.evaluate(() => window.__strike.setSpeed(4));
    const dir = join(out, `${group}-${look}-loop`), stamps = [];
    mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    for (let k = 0; Date.now() - t0 < 6000; k++) {
      await page.screenshot({ path: join(dir, `${String(k).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 88 });
      stamps.push(Date.now() - t0);
    }
    writeFileSync(join(dir, 'stamps.json'), JSON.stringify(stamps));
    await page.evaluate(() => window.__strike.setSpeed(1));
    console.log(`kitShots: ${look} loop ${stamps.length} frames, battle at ${(await time()).toFixed(1)} s`);
  }
  await page.waitForFunction(t => (window.__strike?.time?.() ?? 0) >= t && !!window.__strike.front(), at, { timeout: 420000, polling: 250 });
  // (Not paused: the pause drains the world's colours, the kit's 3D pieces with it; the marks keep theirs. Every look is
  // shot running at ×1, at the same moment, so the pieces are seen in their own colours; `--paused` pauses as
  // tools/aimLineShot.mjs does.)
  if (process.argv.includes('--paused')) await page.keyboard.press('Space');
  await page.evaluate(() => { window.__strike.setMoney(9999); window.__strike.pickType('hog'); });
  await page.waitForTimeout(600);
  const line = await page.evaluate(() => { const pts = window.__strike.lineOnScreen(); return pts.length ? { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length } : null; });
  const p = line ?? { x: 800, y: 450 }, a = { x: p.x - 90, y: p.y + 20 }, b = { x: p.x + 90, y: p.y - 20 };
  const [ga, gb] = await page.evaluate(q => q.map(s => window.__strike.groundOf(s.x, s.y)), [a, b]);
  /** The strafe drawn from screen point `from` to `to`, held, a shot named `name`, then let go with Escape. */
  const strafe = async (from, to, name) => {
    await page.mouse.move(from.x, from.y, { steps: 4 });
    await page.waitForTimeout(400);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 20 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `${group}-${look}-${name}.png`) });
    if (name === 'play') {
      // (The frame's GPU time with the strafe held, paused: the mean of 40 frames' timestamps.)
      const ms = [];
      for (let k = 0; k < 40; k++) { ms.push(await page.evaluate(() => window.__strike.gpuMs?.() ?? null)); await page.waitForTimeout(60); }
      const got = ms.filter(v => typeof v === 'number');
      console.log(`kitShots: ${look} string retrace ms ${await page.evaluate(() => globalThis.__kitRetraceMs ?? 'none')}`);
      console.log(`kitShots: ${look} passes ${JSON.stringify(await page.evaluate(() => window.__strike.gpuPasses?.() ?? {}))}`);
      console.log(`kitShots: ${look} gpu ms mean ${(got.reduce((x, y) => x + y, 0) / Math.max(1, got.length)).toFixed(3)} max ${Math.max(...got).toFixed(3)} (${got.length})`);
    }
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await page.waitForTimeout(300);
  };
  await strafe(a, b, 'play');
  if (group === 'front') {
    const q = await page.evaluate(() => window.__strike.front());
    const ours = q.tanks.filter(t => t.side === 'ours' && t.hp > 0 && !t.isOnRoad), theirs = q.tanks.filter(t => t.side === 'theirs' && t.hp > 0);
    let best = null;
    for (const u of ours) for (const v of theirs) { const d = Math.hypot(u.x - v.x, u.y - v.y); if (!best || d < best.d) best = { d, x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 }; }
    if (best) { await page.evaluate(c => window.__strike.lookAtPoint(c.x, c.y, 520), best); await page.waitForTimeout(1500); await page.screenshot({ path: join(out, `${group}-${look}-close.png`) }); }
  } else if (group === 'call' && ga && gb) {
    await page.evaluate(c => window.__strike.lookAtPoint(c.x, c.y, 560), { x: (ga.x + gb.x) / 2, y: (ga.y + gb.y) / 2 });
    await page.waitForTimeout(1500);
    const [sa, sb] = await page.evaluate(g => g.map(q => window.__strike.screenOf(q.x, q.y)), [ga, gb]);
    if (sa && sb) await strafe(sa, sb, 'close');
  } else if (group === 'flag') {
    await page.evaluate(() => { window.__strike.lookAtPosition(300); });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, `${group}-${look}-close.png`) });
  }
  // (The frame's cost: the view's own average, GPU time where the page has timestamps.)
  const stats = await page.evaluate(() => window.__strike.frameStats?.() ?? null).catch(() => null);
  console.log(`kitShots: ${look} done at ${(await time()).toFixed(1)} s ${stats ? JSON.stringify(stats) : ''}`);
  await page.close();
}
try {
  for (const look of list.split(',')) await shoot(look);
} finally {
  console.log('kitShots: page errors', errors.length, errors.slice(0, 6).join(' / '));
  await browser.close();
  await server.close();
}
