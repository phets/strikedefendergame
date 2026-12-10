/**
 * The mock-up front looks pictured (in the strike video game; src/ui/frontLook.ts, `?frontlook=a..e`): front-1
 * served by vite, headless on the GPU, played with calls a player could make until its five stretches differ (one
 * advancing as a bulge, one pushed back, the rest standing), the battle's clock then held, and every look shot on
 * that same state: a still from the opening camera, a still close on the bulge, and a 5 s loop from the opening
 * camera (the rules stepped by hand between frames, each frame shot in all five looks). Then the comparison sheet.
 *
 *   node tools/frontLookVariants.mjs <out folder>     (LOOKS=a,c: only those; STILLS=1: no loops)
 *
 * @module
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AWAKE_FLAGS, launchBrowser, startVite } from './lib/lookPage.mjs';

const out = process.argv[2];
if (!out) throw new Error('frontLookVariants: node tools/frontLookVariants.mjs <out folder>');
mkdirSync(out, { recursive: true });
/** The looks: the flag's letter, its name, and how it shows movement (the sheet's caption). */
const LINE_LOOKS = [
  ['a', 'pulse', 'Soft waves of light in the wash travel the way the line moves; a standing stretch is calm.'],
  ['b', 'pressure', "The pushing side's colour glows and bleeds across the line, breathing; standing is balanced."],
  ['c', 'wake', 'The line leaves fading ghosts where it stood 10, 20 and 30 s ago; gained ground light, lost ground red.'],
  ['d', 'teeth', 'Teeth on the line point at the enemy; rows of them march off it the way it moves, flat where pushed.'],
  ['e', 'creep', "A watercolour edge: wet tongues seep forward where we gain, the enemy's seep into ours where we lose."],
];
/** The movement's cues on the units' zones (look u; SET=u): the file's name, the caption, the cue. */
const ZONE_CUES = [
  ['u', 'pulse', "Crests of light in the advancing side's ground lap at the shared border; calm where it stands.", 'pulse'],
  ['u', 'pressure', "The advancing side's colour glows at the border and bleeds across it, breathing; its line the bolder.", 'pressure'],
  ['u', 'wake', "The border's place of 15 s ago stays as a ghost; the ground between takes the gainer's colour.", 'wake'],
  ['u', 'creep', "Wet tongues of the advancing side's colour seep across the border and dry.", 'creep'],
];
const LOOKS = (process.env.SET === 'u' ? ZONE_CUES : LINE_LOOKS).filter(l => !process.env.LOOKS || process.env.LOOKS.split(',').includes(l[process.env.SET === 'u' ? 1 : 0]));
const FPS = 15, LOOP_S = 5, FRAMES = FPS * LOOP_S, LEAD = 8, W = 1600, H = 900;
const { server, origin } = await startVite();
const browser = await launchBrowser(AWAKE_FLAGS);
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => { console.error(`frontLookVariants: page error: ${e}`); code = 1; });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(`frontLookVariants: ${m.text().slice(0, 600)}`); });
  // (The battle's clock held from its first frame: every step is this tool's, so the play is the same each run.)
  await page.addInitScript(look => { window.__frontLook = { look, freeze: true, steps: 0, noCues: true }; }, LOOKS[0][0]);
  await page.goto(`${origin}look/game.html?mission=front-1&frontlook=${LOOKS[0][0]}${process.env.QUERY ? `&${process.env.QUERY}` : ''}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 30 && !!window.__strike.front(), null, { timeout: 300000 });
  const state = () => page.evaluate(() => ({ time: window.__strike.time(), front: window.__strike.front() }));
  /** The battle's clock held, then run `seconds` s of its own time as fast as the frames go. */
  const run = async seconds => {
    await page.evaluate(n => { window.__frontLook.freeze = true; window.__frontLook.steps = n; }, Math.round(seconds * 50));
    await page.waitForFunction(() => window.__frontLook.steps <= 0, null, { timeout: 120000, polling: 16 });
  };
  const frames = n => page.evaluate(k => new Promise(done => { const tick = () => (k-- > 0 ? requestAnimationFrame(tick) : done()); tick(); }), n);
  /** The heavy battery called along stretch `k`'s line of `side`, where its tanks stand now. */
  const shell = (k, side) => page.evaluate(([n, s]) => {
    const all = window.__strike.front().tanks.filter(t => t.side === s && t.hp > 0 && t.stretch === n);
    if (!all.length) return false;
    const ys = all.map(t => t.y), x = all.reduce((sum, t) => sum + t.x, 0) / all.length;
    return window.__strike.strikeLine('heavy', { x, y: Math.min(...ys) - 10 }, { x, y: Math.max(...ys) + 10 });
  }, [k, side]);
  const opening = [1300, -4800, 1900];
  // The play: stretch 1's enemy shelled until none stands (our tanks go forward there: the bulge), our own line
  // on stretch 3 shelled once (pushed back there); held as soon as one stretch advances, one is pushed back, one
  // stands, and the bulge is 45 m past its neighbour.
  const FORWARD = Number(process.env.FORWARD ?? 1), BACK = Number(process.env.BACK ?? 3), BACK_AT = Number(process.env.BACK_AT ?? 8), LEAST = Number(process.env.LEAST ?? 60), BULGE = Number(process.env.BULGE ?? 45), MOST = Number(process.env.MOST ?? 200);
  let q = await state(), isBackCalled = false;
  for (let next = 0; q.time < MOST;) {
    const lines = q.front.stretches.map(s => s.line), flows = q.front.stretches.map(s => s.flow);
    const bulge = lines[FORWARD] - Math.max(lines[FORWARD - 1] ?? -1e9, lines[FORWARD + 1] ?? -1e9);
    if (q.time >= next) {
      next = q.time + 5;
      // (No call in the last seconds before the bulge is big enough: the shots without bursts and flying earth.)
      const enemy = q.front.tanks.filter(t => t.side === 'theirs' && t.hp > 0 && t.stretch === FORWARD).length;
      const called = enemy && bulge < BULGE - 30 ? await shell(FORWARD, 'theirs') : false;
      if (!isBackCalled && q.time >= BACK_AT) isBackCalled = await shell(BACK, 'ours');
      console.log(`frontLookVariants: ${q.time.toFixed(1)} s lines ${lines.map(Math.round)} flows ${flows} bulge ${Math.round(bulge)} enemy on ${FORWARD}: ${enemy} called ${called} back ${isBackCalled}`);
    }
    const dent = Math.min(lines[BACK - 1] ?? 1e9, lines[BACK + 1] ?? 1e9) - lines[BACK];
    // (The play is the same each run: HOLD, s, holds it at a moment picked from an earlier run's log.)
    if (process.env.HOLD ? q.time >= Number(process.env.HOLD) : q.time >= LEAST && flows.includes(0) && flows[FORWARD] === 1 && flows[BACK] === -1 && bulge >= BULGE && dent >= 30) break;
    await run(0.25);
    q = await state();
  }
  await run(0);
  await page.waitForTimeout(Number(process.env.SETTLE ?? 6000));
  q = await state();
  const report = { time: q.time, lines: q.front.stretches.map(s => Math.round(s.line)), flows: q.front.stretches.map(s => s.flow), ours: q.front.ours, theirs: q.front.theirs };
  console.log(`frontLookVariants: held ${JSON.stringify(report)}`);
  writeFileSync(join(out, 'state.json'), JSON.stringify(report, null, 1));
  if (process.env.PROBE) {
    // (A probe: the same picture every 2 s, its colours' spread and the frames drawn between.)
    for (let k = 0; k < 12; k++) {
      const f0 = await page.evaluate(() => window.__strike.frames());
      await page.waitForTimeout(2000);
      const f1 = await page.evaluate(() => window.__strike.frames()), st = await sharp(await page.screenshot()).stats();
      console.log(`frontLookVariants: probe ${k} frames ${f1 - f0} in 2 s, spread ${st.channels.map(c => c.stdev.toFixed(1))} mean ${st.channels.map(c => c.mean.toFixed(1))}`);
      if (k === 5) await page.screenshot({ path: join(out, 'probe5.png') });
    }
  }
  const setLook = (look, clock, cue) => page.evaluate(([l, c, k]) => { window.__frontLook.look = l; window.__frontLook.clock = c; window.__frontLook.cue = k; }, [look, clock, cue ?? null]);
  const lookAt = p => page.evaluate(([x, y, d]) => window.__strike.lookAtPoint(x, y, d), p);
  // The stills: each look on the held state, the looks' clock at the same beat.
  // (Close on the line's biggest step: between the two stretches CLOSE_ON names.)
  const [ca, cb] = (process.env.CLOSE_ON ?? '2,3').split(',').map(k => q.front.stretches[Number(k)].mid), bulgeMid = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 }, STILL_CLOCK = Number(process.env.CLOCK ?? 1.7);
  for (const [view, at] of [['still', opening], ['close', [bulgeMid.x + 20, bulgeMid.y, Number(process.env.CLOSE ?? 600)]]]) {
    await lookAt(at);
    await page.waitForTimeout(1200);
    for (const [look, name, , cue] of LOOKS) {
      await setLook(look, STILL_CLOCK, cue);
      await frames(4);
      await page.screenshot({ path: join(out, `${look}-${name}-${view}.png`) });
    }
  }
  if (!process.env.STILLS) {
    // The loops: LEAD frames before the loop's first (the seam's cross-fade), then the loop; the rules stepped
    // between frames, each frame shot in every look.
    await lookAt(opening);
    await page.waitForTimeout(1200);
    const shots = Object.fromEntries(LOOKS.map(l => [l[1], []]));
    let stepped = 0;
    for (let i = -LEAD; i < FRAMES; i++) {
      const due = Math.round(((i + LEAD + 1) * 50) / FPS);
      await page.evaluate(n => { window.__frontLook.steps = n; }, due - stepped);
      stepped = due;
      await page.waitForFunction(() => window.__frontLook.steps <= 0, null, { timeout: 60000, polling: 'raf' });
      for (const [look, name, , cue] of LOOKS) {
        await setLook(look, (i + FRAMES) / FPS, cue);
        await frames(2);
        shots[name].push(await page.screenshot({ type: 'jpeg', quality: 95 }));
      }
      if (i % 15 === 0) console.log(`frontLookVariants: frame ${i} of ${FRAMES}`);
    }
    for (const [look, name] of LOOKS) {
      const small = await Promise.all(shots[name].map(b => sharp(b).resize(800).raw().toBuffer({ resolveWithObject: true })));
      const { width, height, channels } = small[0].info, loop = [];
      for (let j = 0; j < FRAMES; j++) {
        const now = small[j + LEAD].data, k = j - (FRAMES - LEAD);
        // (The loop's last frames fade into the ones before its first: the battle's own step back is not seen.)
        if (k < 0) { loop.push(now); continue; }
        const before = small[k].data, t = (k + 1) / (LEAD + 1), mixed = Buffer.alloc(now.length);
        for (let b = 0; b < now.length; b++) mixed[b] = Math.round(now[b] * (1 - t) + before[b] * t);
        loop.push(mixed);
      }
      await sharp(Buffer.concat(loop), { raw: { width, height: height * FRAMES, channels, pageHeight: height } }).webp({ quality: 82, effort: 4, loop: 0, delay: Array(FRAMES).fill(Math.round(1000 / FPS)) }).toFile(join(out, `${look}-${name}-loop.webp`));
      console.log(`frontLookVariants: ${look}-${name}-loop.webp`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
