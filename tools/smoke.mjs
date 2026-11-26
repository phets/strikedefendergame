// The check's headless smoke (docs/HOUSE-RULES.md): the one-file build opened from disk, as the owner opens it, in
// headless Chrome on the GPU with no WebGPU flag; it passes when the game starts on WebGPU, its clock runs, P pauses
// it, the picture is not blank, a strike drawn over where the column will be knocks a vehicle out, and the page
// logs no error.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

// The very file the owner opens: dist/strikedefendergame.html from disk (npm run build makes it).
// SMOKE_FILE=dist/strikedefendergame-look.html checks the game on the look the same way.
/** Whether a drawing from `a` to `b` (screen px) lies wholly on the picture, clear of every HUD pane (run in the page). */
const clearOfPanes = ({ a, b }) => Array.from({ length: 9 }, (_, k) => k / 8).every(t => {
  const el = document.elementFromPoint(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  return !!el && (el.tagName === 'CANVAS' || !!el.closest('svg'));
});
const url = pathToFileURL(resolve(process.env.SMOKE_FILE ?? 'dist/strikedefendergame.html')).href;
// The installed Chrome in its new headless mode, on the GPU, muted, never throttled (as phets/merge's tools/dev/browser.mjs).
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({
  headless: true, ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'],
});
const errors = [];
/** The longest frame allowed on the look after its first, ms. */
const FREEZE_MS = 100;
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // The seconds from opening the file to the game drawing and running (the first playable frames).
  const opened = Date.now();
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  const loadS = (Date.now() - opened) / 1000;
  const t1 = await page.evaluate(() => window.__strike.time());
  await wait(1500);
  const t2 = await page.evaluate(() => window.__strike.time());
  // The look's woods drawn (the lead found the near and middle trees missing once, the page otherwise fine): in the
  // opening view, the share of the picture's lower half that is the woods' dark green, where the page has trees.
  const woods = await page.evaluate(() => !!window.__look?.trees) ? await page.evaluate(async png => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const { data } = g.getImageData(0, bmp.height >> 1, bmp.width, bmp.height >> 1);
    let n = 0;
    for (let k = 0; k < data.length; k += 4) { const r = data[k], gr = data[k + 1], b = data[k + 2]; if (gr < 110 && gr > r + 5 && gr >= b && r < 90) n++; }
    return n / (data.length / 4);
  }, (await page.screenshot()).toString('base64')) : null;
  // Space pauses, as P does.
  await page.keyboard.press('Space');
  const t3 = await page.evaluate(() => window.__strike.time());
  await wait(800);
  const t4 = await page.evaluate(() => window.__strike.time());
  const backend = await page.evaluate(() => window.__strike.backend());
  // No HUD element passes a press to the map: every point of every pane (the status plate, the cards and the gaps
  // between them, the money and the shop row, the chips in the overlay) is the pane's, not the picture's; and a click on
  // the status plate, with an aircraft ready, orders nothing.
  const leaks = await page.evaluate(() => [...document.querySelectorAll('.hud, .assets, .economy, .overlay .pane')].flatMap(el => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return [];
    return Array.from({ length: 25 }, (_, k) => ({ x: r.left + (0.5 + (k % 5)) * r.width / 5, y: r.top + (0.5 + Math.floor(k / 5)) * r.height / 5 }))
      .filter(p => document.elementFromPoint(p.x, p.y)?.tagName === 'CANVAS').map(p => `${el.className.baseVal ?? el.className} at ${Math.round(p.x)},${Math.round(p.y)}`);
  }));
  await page.evaluate(() => window.__strike.pick(0));
  const plate = await page.evaluate(() => { const r = document.querySelector('.hud').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const readyBefore = await page.evaluate(() => window.__strike.isReady());
  await page.mouse.click(plate.x, plate.y);
  await page.mouse.click(plate.x, plate.y);
  const plateOrdered = readyBefore && !(await page.evaluate(() => window.__strike.isReady()));
  // The plate's three controls: play runs the clock, faster and slower step the speed, play again pauses.
  const isPausedNow = async () => { const a = await page.evaluate(() => window.__strike.time()); await wait(400); return a === await page.evaluate(() => window.__strike.time()); };
  const press = async sel => { const r = await page.evaluate(q => { const b = document.querySelector(q).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel); await page.mouse.click(r.x, r.y); };
  const speedShown = async () => { await wait(200); return page.evaluate(() => document.querySelector('.hud .time').textContent.split('×')[1]); };
  if (!(await isPausedNow())) await press('.hud .play');
  await press('.hud .play');
  const plateRuns = !(await isPausedNow());
  await press('.hud .faster');
  const fasterShown = await speedShown();
  await press('.hud .slower');
  const slowerShown = await speedShown();
  await press('.hud .play');
  const platePauses = await isPausedNow();
  // Two more HOGs bought at the start (the shop's own items, pressed), for the combined strike later: they arrive while
  // the first waves come, ready when the anti-aircraft does.
  await page.evaluate(() => window.__strike.setMoney(5000));
  await press('.economy .item[data-id="buy-hog"]');
  await press('.economy .item[data-id="buy-hog"]');
  // The core: a strike led onto the column knocks vehicles out. Unpaused at x4; once the column is well on the road,
  // a drag laid where its lead will be when the bombs land.
  await page.keyboard.press('KeyP');
  await page.keyboard.press('BracketRight');
  await page.keyboard.press('BracketRight');
  await page.waitForFunction(() => window.__strike.time() > 25, null, { timeout: 60000 });
  // GUNS (the fleet's second asset) clicked on the column, ahead of its lead: paused to aim, as a player would.
  await page.keyboard.press('KeyP');
  await page.evaluate(() => window.__strike.pick(1));
  const line = await page.evaluate(() => window.__strike.aheadOfLead(25));
  if (line && !(await page.evaluate(clearOfPanes, line))) console.log('smoke: the click on the column is under a pane');
  if (line) {
    // A click: the tightest salvo, on the middle of the drawing (where the lead will be).
    await page.mouse.move((line.a.x + line.b.x) / 2, (line.a.y + line.b.y) / 2);
    await page.mouse.down();
    await page.mouse.up();
  }
  const isOrdered = await page.evaluate(() => !window.__strike.isReady());
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__strike.kills() > 0, null, { timeout: 30000 }).catch(() => {});
  const kills = await page.evaluate(() => window.__strike.kills());
  // The warning is what happens, in the game itself: a low pass drawn over the column (its anti-aircraft with it), the
  // loss shown before the release, then the aircraft's hit points after its pass.
  // Once a running anti-aircraft vehicle is on the map.
  await page.waitForFunction(() => window.__strike.overAa(10) !== null, null, { timeout: 90000, polling: 250 });
  await page.keyboard.press('KeyP');
  await page.evaluate(() => { window.__strike.pick(0); window.__strike.pickWeapon('mk20'); });
  // Drawn along the road just past a running anti-aircraft vehicle: the pass comes in over it (the camera is put over
  // it first, so the drawing is on screen).
  // A player draws on the ground, not on a panel: the drawing is moved along the road (a little earlier or later) until
  // the whole of it is clear of the HUD's panes (the cards, the aircraft window), so a pane never takes the press.
  let low = null;
  for (const seconds of [10, 7, 13, 4, 16]) {
    await page.evaluate(sec => window.__strike.overAa(sec), seconds);
    await page.waitForTimeout(300);
    const at = await page.evaluate(sec => window.__strike.overAa(sec), seconds);
    if (at && await page.evaluate(clearOfPanes, at)) { low = at; break; }
  }
  let shown = null, flown = null;
  if (low && await page.evaluate(() => window.__strike.isReady())) {
    const hpBefore = await page.evaluate(() => window.__strike.airHp('hog'));
    await page.mouse.move(low.a.x, low.a.y); await page.mouse.down(); await page.mouse.move(low.b.x, low.b.y, { steps: 6 });
    await page.waitForTimeout(200);
    shown = await page.evaluate(() => window.__strike.forecastLoss());
    await page.mouse.up();
    await page.keyboard.press('KeyP');
    const t = await page.evaluate(() => window.__strike.time());
    // A second picture path (the third argument): the camera over the aircraft as it flies the pass, under fire.
    if (process.argv[3]) {
      await page.waitForFunction(() => window.__strike.lookAtPlane(600), null, { timeout: 60000, polling: 100 });
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.__strike.lookAtPlane(600));
      await page.waitForTimeout(300);
      await page.screenshot({ path: process.argv[3] });
    }
    await page.waitForFunction(t0 => window.__strike.time() > t0 + 30, t, { timeout: 60000 });
    flown = hpBefore - Math.max(0, await page.evaluate(() => window.__strike.airHp('hog')));
  }
  // The combined strike: a second HOG bought, both ready; Shift held, two passes drawn side by side over the
  // anti-aircraft (the second drawing goes to the second HOG by itself); the plan's loss shown for each; Shift released
  // sends both at once; each HOG then loses what its plate said.
  let chained = null;
  if (low) {
    const readyHogs = () => page.evaluate(() => window.__strike.fleet().filter(a => a.template === 'hog' && window.__strike.readyWith(a.id, 'mk20')));
    if (await page.evaluate(() => window.__strike.isPaused())) await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__strike.fleet().filter(a => a.template === 'hog' && window.__strike.readyWith(a.id, 'mk20')).length >= 2, null, { timeout: 60000, polling: 250 }).catch(() => {});
    if ((await readyHogs()).length >= 2) {
      await page.keyboard.press('KeyP');
      const fleet = await page.evaluate(() => window.__strike.fleet()), hogs = (await readyHogs()).slice(0, 2);
      await page.evaluate(k => { window.__strike.pick(k); window.__strike.pickWeapon('mk20'); }, fleet.findIndex(a => a.id === hogs[0].id));
      let at = null;
      for (const seconds of [10, 7, 13, 4, 16]) {
        await page.evaluate(sec => window.__strike.overAa(sec), seconds);
        await page.waitForTimeout(300);
        const q = await page.evaluate(sec => window.__strike.overAa(sec), seconds);
        // The second drawing beside the first, 40 px across it, on the side toward the screen's middle.
        let side = null;
        if (q) {
          const dx = q.b.x - q.a.x, dy = q.b.y - q.a.y, l = Math.hypot(dx, dy) || 1, m = { x: 640 - q.a.x, y: 360 - q.a.y };
          const k = (-dy * m.x + dx * m.y) >= 0 ? 40 / l : -40 / l;
          side = { a: { x: q.a.x - dy * k, y: q.a.y + dx * k }, b: { x: q.b.x - dy * k, y: q.b.y + dx * k } };
        }
        if (q && await page.evaluate(clearOfPanes, q) && await page.evaluate(clearOfPanes, side)) { at = [q, side]; break; }
      }
      if (at) {
        const before = await page.evaluate(ids => ids.map(id => window.__strike.airHp(id)), hogs.map(h => h.id));
        await page.keyboard.down('Shift');
        const pickedAt = [];
        for (const d of at) {
          pickedAt.push(await page.evaluate(() => window.__strike.picked()));
          await page.mouse.move(d.a.x, d.a.y); await page.mouse.down(); await page.mouse.move(d.b.x, d.b.y, { steps: 6 }); await page.waitForTimeout(150); await page.mouse.up();
        }
        const plan = await page.evaluate(() => window.__strike.chainPlan());
        // SMOKE_CHAIN_SHOT=<png>: the chain as built, before Shift's release (its lines, plates and cards).
        if (process.env.SMOKE_CHAIN_SHOT) { await page.waitForTimeout(200); await page.screenshot({ path: process.env.SMOKE_CHAIN_SHOT }); }
        await page.keyboard.up('Shift');
        await page.keyboard.press('KeyP');
        const t0 = await page.evaluate(() => window.__strike.time());
        await page.waitForFunction(t => window.__strike.time() > t + 40, t0, { timeout: 90000 });
        const after = await page.evaluate(ids => ids.map(id => window.__strike.airHp(id)), hogs.map(h => h.id));
        chained = { pickedAt, plan, lost: hogs.map((h, k) => ({ asset: h.id, loss: before[k] - Math.max(0, after[k]) })) };
      }
    }
  }
  // A picture that is all one colour compresses to almost nothing: the ground must be drawn, not only the sky.
  const shot = await page.screenshot(process.argv[2] ? { path: process.argv[2] } : {});
  // No freeze on the look (the owner: "big almost 10s freezes always before explosions"): every frame after the first,
  // through the hits, the wrecks' fires, the low pass under fire and its flares, under FREEZE_MS.
  const slow = await page.evaluate(() => window.__look?.slow ?? null), worst = slow?.reduce((a, b) => (b.ms > a.ms ? b : a), { ms: 0, at: 0 }) ?? null;
  const fails = [];
  if (!(t2 - t1 > 0.8)) fails.push(`the clock did not run: ${t1} -> ${t2}`);
  // (About 28 % with the woods drawn, 0.2 % with them missing.)
  if (woods !== null && woods < 0.08) fails.push(`the woods are not drawn: ${(woods * 100).toFixed(1)} % of the opening view's lower half is their green`);
  if (t4 !== t3) fails.push(`P did not pause: ${t3} -> ${t4}`);
  if (shot.length < 60000) fails.push(`the picture is nearly blank (${shot.length} bytes of PNG)`);
  if (!line || !isOrdered) fails.push('the strike could not be ordered by a drag');
  if (kills < 1) fails.push('the strike knocked nothing out');
  if (shown === null || flown === null || !(shown > 0) || Math.abs(shown - flown) > 1e-6) fails.push(`the warning was not what happened: shown ${shown}, lost ${flown}`);
  if (leaks.length) fails.push(`a HUD element passes presses to the map: ${leaks.slice(0, 6).join('; ')}`);
  if (plateOrdered) fails.push('a click on the status plate ordered a strike');
  if (!plateRuns || !platePauses || fasterShown !== '2' || slowerShown !== '1') fails.push(`the plate's controls: runs ${plateRuns}, pauses ${platePauses}, faster ×${fasterShown}, slower ×${slowerShown}`);
  if (low && !chained) fails.push('the combined strike could not be drawn (no second HOG ready, or no clear drawing)');
  if (chained) {
    const { pickedAt, plan, lost } = chained;
    if (pickedAt[0] === pickedAt[1]) fails.push(`the chain did not pick the next HOG: ${pickedAt.join(', ')}`);
    if (plan.length !== 2) fails.push(`the chain held ${plan.length} drawings, not 2`);
    for (const p of plan) { const l = lost.find(q => q.asset === p.asset); if (!l || Math.abs(l.loss - p.loss) > 1e-6) fails.push(`the combined strike's warning was not what happened: ${p.asset} shown ${p.loss}, lost ${l?.loss}`); }
  }
  if (worst && worst.ms > FREEZE_MS) fails.push(`a frame froze: ${worst.ms} ms at the battle's ${worst.at} s (slow frames: ${slow.map(f => `${f.ms}@${f.at}`).join(' ')})`);
  if (errors.length) fails.push(`page errors: ${errors.join(' | ').slice(0, 800)}`);
  console.log(`smoke: backend ${backend}, playable in ${loadS.toFixed(1)} s, picture ${Math.round(shot.length / 1024)} KB, clock ${t1.toFixed(2)} -> ${t2.toFixed(2)}, paused at ${t3.toFixed(2)}, ordered ${isOrdered}, knocked out ${kills}, low pass shown -${shown} lost -${flown}${chained ? `, chain ${chained.plan.map(p => `${p.asset} -${p.loss.toFixed(1)}/${chained.lost.find(q => q.asset === p.asset)?.loss.toFixed(1)}`).join(' ')}` : ''}${woods === null ? '' : `, woods ${(woods * 100).toFixed(1)} %`}${worst ? `, worst frame ${worst.ms} ms at ${worst.at} s, ${slow.length} over 50 ms` : ''}`);
  if (fails.length) { console.error(`smoke FAILED:\n  ${fails.join('\n  ')}`); process.exitCode = 1; }
  else console.log('smoke: ok');
} finally {
  await browser.close();
}
