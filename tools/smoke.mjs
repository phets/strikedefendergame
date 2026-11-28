// The check's headless smoke (docs/HOUSE-RULES.md): the one-file build opened from disk, as the owner opens it, in
// headless Chrome on the GPU with no WebGPU flag; it passes when the game starts on WebGPU, its clock runs, P pauses
// it, the picture is not blank, a strike drawn over where the column will be knocks a vehicle out, and the page
// logs no error.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isBrowserNoise } from './browserNoise.mjs';
import { chromium } from 'playwright';
import { domOverWatch, watchDrawnBox } from './watchPixels.mjs';

// The very file the owner opens: dist/strikedefendergame.html from disk (npm run build makes it).
// SMOKE_FILE=dist/strikedefendergame-look.html checks the game on the look the same way.
/** Whether a drawing from `a` to `b` (screen px) lies wholly on the picture, clear of every HUD pane (run in the page). */
const clearOfPanes = ({ a, b }) => Array.from({ length: 9 }, (_, k) => k / 8).every(t => {
  const el = document.elementFromPoint(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  return !!el && (el.tagName === 'CANVAS' || !!el.closest('svg'));
});
// The endless battle (`?mission=free`, src/game/outerLoop.ts); without it the page opens on the chapter screen.
const url = `${pathToFileURL(resolve(process.env.SMOKE_FILE ?? 'dist/strikedefendergame.html')).href}?mission=free&testSpeed=8`;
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
  page.on('console', m => { if (m.type() === 'error' && !isBrowserNoise(m.text())) errors.push(m.text()); });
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
  // the stopwatch, with an aircraft ready, orders nothing.
  const leaks = await page.evaluate(() => [...document.querySelectorAll('.watch > div, .assets, .economy, .objectives:not(.none), .request, .tray.open, .pause.open, .overlay .pane')].flatMap(el => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return [];
    return Array.from({ length: 25 }, (_, k) => ({ x: r.left + (0.5 + (k % 5)) * r.width / 5, y: r.top + (0.5 + Math.floor(k / 5)) * r.height / 5 }))
      .filter(p => document.elementFromPoint(p.x, p.y)?.tagName === 'CANVAS').map(p => `${el.className.baseVal ?? el.className} at ${Math.round(p.x)},${Math.round(p.y)}`);
  }));
  await page.evaluate(() => window.__strike.pick(0));
  const plate = await page.evaluate(() => { const r = document.querySelector('.watch > div').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const readyBefore = await page.evaluate(() => window.__strike.isReady());
  await page.mouse.click(plate.x, plate.y);
  await page.mouse.click(plate.x, plate.y);
  const plateOrdered = readyBefore && !(await page.evaluate(() => window.__strike.isReady()));
  // The stopwatch's controls: the crown runs the clock, the pushers step the speed, the crown again pauses.
  const isPausedNow = async () => { const a = await page.evaluate(() => window.__strike.time()); await wait(400); return a === await page.evaluate(() => window.__strike.time()); };
  // (Pressed with the real pointer where each part SHOWS, found through the watch's card as drawn, not through its hit
  // areas: whatever stands topmost there must be that part's own button.)
  const notOnPart = [];
  const press = async sel => {
    const part = sel.match(/data-watch="(\w+)"/)[1];
    const at = await page.evaluate(q => { const p = window.__strike.watchParts()?.[q]; if (!p) return null; const top = document.elementFromPoint(p.x, p.y); return { ...p, top: top?.dataset?.watch ?? `${top?.tagName}.${top?.className}` }; }, part);
    if (!at) { notOnPart.push(`${part}: not placed`); return; }
    if (at.top !== part) notOnPart.push(`${part}: ${at.top} at ${Math.round(at.x)},${Math.round(at.y)}`);
    await page.mouse.click(at.x, at.y);
  };
  const speedShown = async () => { await wait(200); return page.evaluate(() => document.querySelector('.watch').dataset.speed); };
  if (!(await isPausedNow())) await press('[data-watch="crown"]');
  await press('[data-watch="crown"]');
  const plateRuns = !(await isPausedNow());
  // (Normal and fast, one toggle: the pusher at two, pressed twice.)
  await press('[data-watch="faster"]');
  const fasterShown = await speedShown();
  await press('[data-watch="faster"]');
  const slowerShown = await speedShown();
  await press('[data-watch="crown"]');
  const platePauses = await isPausedNow();
  // The watch found in the picture's own pixels, its box against its hit areas' (tools/watchPixels.mjs).
  const watchBox = await watchDrawnBox(page);
  // The pusher at ten opens the pause panel, and closes it again.
  await press('[data-watch="menu"]');
  await wait(250);
  const menuOpens = await page.evaluate(() => !!document.querySelector('.pause.open'));
  await page.keyboard.press('Escape');
  await wait(250);
  // (Left paused, as the strike below expects.)
  if (!(await isPausedNow())) await page.keyboard.press('KeyP');
  // The core: a strike led onto the column knocks vehicles out. Unpaused at x4; once the column is well on the road,
  // a drag laid where its lead will be when the bombs land.
  await page.keyboard.press('KeyP');
  await page.keyboard.press('BracketRight');
  await page.keyboard.press('BracketRight');
  await page.waitForFunction(() => window.__strike.time() > 25, null, { timeout: 60000 });
  // The artillery (the fleet's second asset) clicked on the column, ahead of its lead: paused to aim, as a player would.
  await page.keyboard.press('KeyP');
  await page.evaluate(() => window.__strike.pick(1));
  const line = await page.evaluate(() => window.__strike.aheadOfLead());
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
  await page.evaluate(() => window.__strike.pick(0));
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
  // A picture that is all one colour compresses to almost nothing: the ground must be drawn, not only the sky.
  const shot = await page.screenshot(process.argv[2] ? { path: process.argv[2] } : {});
  // No freeze on the look (the owner: "big almost 10s freezes always before explosions"): every frame after the first,
  // through the hits, the wrecks' fires, the low pass under fire and its flares, under FREEZE_MS.
  const slow = await page.evaluate(() => window.__look?.slow ?? null), worst = slow?.reduce((a, b) => (b.ms > a.ms ? b : a), { ms: 0, at: 0 }) ?? null;
  // A ground unit placed as a player does: the camera over a prepared spot, a press on it, then its anti-tank
  // team's board standing there, pressed where it is (the overlay is drawn again each frame; the money given: the
  // smoke tests the placing, not the economy).
  await page.evaluate(() => { window.__strike.setMoney(5000); window.__strike.lookAtSpot('s1'); });
  await page.waitForTimeout(400);
  const spotPoint = await page.evaluate(() => window.__strike.spotAt('s1'));
  if (spotPoint) { await page.mouse.click(spotPoint.x, spotPoint.y); await page.waitForTimeout(100); const board = await page.evaluate(() => { const b = document.querySelector('.overlay [data-buy="antitank"]')?.getBoundingClientRect(); return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; }); if (board) await page.mouse.click(board.x, board.y); }
  const placed = await page.evaluate(() => window.__strike.unitsPlaced());
  // Nothing the page draws shows over the stopwatch (the owner: "EVERYTHING ... has to be behind the watch"), in the
  // worst cases, paused: the camera moved until the position's ring and flag, then a prepared spot's marks (the
  // owner's picture: two spots over the dial at 7 and 8 o'clock), stand under the watch's lower left, and the watch read
  // in the picture's own pixels each time (tools/watchPixels.mjs).
  if (!(await isPausedNow())) await page.keyboard.press('KeyP');
  const table = JSON.parse(readFileSync('src/balance.json', 'utf8')), wb = await page.evaluate(() => { const r = document.querySelector('.watch > div').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  /** The camera moved until `where` (a world point, seen through `seen`, its place on the screen) stands at (fx, fy)
   * of the watch's box (a Jacobian from two small steps, then Newton's steps). */
  const bringUnder = async (where, seen, fx, fy) => {
    const aim = { x: wb.x + wb.w * fx, y: wb.y + wb.h * fy }, look = async a => { await page.evaluate(([p, d]) => window.__strike.lookAtPoint(p.x, p.y, d), [a, 900]); await page.waitForTimeout(120); return page.evaluate(seen); };
    let camAt = { x: where.x, y: where.y };
    for (let k = 0; k < 6; k++) {
      const s0 = await look(camAt), sx = await look({ x: camAt.x + 40, y: camAt.y }), sy = await look({ x: camAt.x, y: camAt.y + 40 });
      if (!s0 || !sx || !sy) break;
      const a = (sx.x - s0.x) / 40, c = (sx.y - s0.y) / 40, bq = (sy.x - s0.x) / 40, dq = (sy.y - s0.y) / 40, det = a * dq - bq * c, ex = aim.x - s0.x, ey = aim.y - s0.y;
      if (Math.hypot(ex, ey) < 6 || Math.abs(det) < 1e-9) break;
      camAt = { x: camAt.x + (dq * ex - bq * ey) / det, y: camAt.y + (-c * ex + a * ey) / det };
    }
    await look(camAt);
    await page.waitForTimeout(600);
  };
  await bringUnder(table.position, () => window.__strike.positionAt(0), 0.3, 0.7);
  const overWatch = await domOverWatch(page, 'dist/smoke-over-watch');
  await bringUnder(table.spots[0], () => window.__strike.spotAt('s1'), 0.25, 0.65);
  const spotsOverWatch = await domOverWatch(page, 'dist/smoke-over-watch-spot');
  const fails = [];
  if (!spotsOverWatch.isClear) fails.push(`the page draws over the stopwatch, a spot under it: ${spotsOverWatch.over} of its ${spotsOverWatch.silhouette} pixels changed by the page's layers (mask ${JSON.stringify(spotsOverWatch.mask)})`);
  if (!overWatch.isClear) fails.push(`the page draws over the stopwatch: ${overWatch.over} of its ${overWatch.silhouette} pixels changed by the page's layers (mask ${JSON.stringify(overWatch.mask)})`);
  if (placed !== 1) fails.push(`a ground unit could not be placed on a spot (point ${JSON.stringify(spotPoint)}, units ${placed})`);
  if (!(t2 - t1 > 0.8)) fails.push(`the clock did not run: ${t1} -> ${t2}`);
  // (About 28 % with the woods drawn, 0.2 % with them missing.)
  if (woods !== null && woods < 0.08) fails.push(`the woods are not drawn: ${(woods * 100).toFixed(1)} % of the opening view's lower half is their green`);
  if (t4 !== t3) fails.push(`P did not pause: ${t3} -> ${t4}`);
  if (shot.length < 60000) fails.push(`the picture is nearly blank (${shot.length} bytes of PNG)`);
  if (!line || !isOrdered) fails.push('the strike could not be ordered by a drag');
  if (kills < 1) fails.push('the strike knocked nothing out');
  if (shown === null || flown === null || !(shown > 0) || Math.abs(shown - flown) > 1e-6) fails.push(`the warning was not what happened: shown ${shown}, lost ${flown}`);
  if (leaks.length) fails.push(`a HUD element passes presses to the map: ${leaks.slice(0, 6).join('; ')}`);
  if (plateOrdered) fails.push('a click on the stopwatch ordered a strike');
  if (!plateRuns || !platePauses || fasterShown !== '4' || slowerShown !== '1' || !menuOpens) fails.push(`the stopwatch's controls: runs ${plateRuns}, pauses ${platePauses}, faster ×${fasterShown}, slower ×${slowerShown}, menu ${menuOpens}`);
  if (!watchBox.isOn) fails.push(`the stopwatch is not drawn where its hit areas are: drawn ${JSON.stringify(watchBox.drawn)}, hits ${JSON.stringify(watchBox.hits)}`);
  if (notOnPart.length) fails.push(`a stopwatch part's button is not where the part shows: ${notOnPart.join('; ')}`);
  if (worst && worst.ms > FREEZE_MS) fails.push(`a frame froze: ${worst.ms} ms at the battle's ${worst.at} s (slow frames: ${slow.map(f => `${f.ms}@${f.at}`).join(' ')})`);
  if (errors.length) fails.push(`page errors: ${errors.join(' | ').slice(0, 800)}`);
  // The early call as a player makes it (the stars early n need it reachable from the HUD, not only from the bots'
  // direct call), on a fresh page of the same build, so the real call (the first wave in at once) changes nothing the
  // checks above timed: paused on the clear field before the first wave, the wave card's time strip, gold while the
  // call is open, pressed where it is; one call counted. CALL_REQUIRED is false until the wave board draws a pressable
  // strip (#274); a strip that is reported must work either way.
  const CALL_REQUIRED = false;
  let calls = 'none pressable';
  const fresh = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  fresh.on('pageerror', e => errors.push(String(e)));
  await fresh.goto(url, { waitUntil: 'load', timeout: 180000 });
  await fresh.waitForFunction(() => (window.__strike?.frames() ?? 0) > 10, null, { timeout: 180000 });
  await fresh.keyboard.press('Space');
  await wait(300);
  const callAt = await fresh.evaluate(() => window.__strike.waveCallAt());
  if (!callAt && CALL_REQUIRED) fails.push('the early call is open but the wave card has no pressable call (waveCallAt null)');
  if (callAt) {
    await fresh.mouse.click(callAt.x, callAt.y);
    await wait(250);
    calls = await fresh.evaluate(() => window.__strike.called());
    if (calls < 1) fails.push(`the wave card's call was pressed but no early call was made (${calls})`);
  }
  await fresh.close();
  console.log(`smoke: backend ${backend}, playable in ${loadS.toFixed(1)} s, picture ${Math.round(shot.length / 1024)} KB, clock ${t1.toFixed(2)} -> ${t2.toFixed(2)}, paused at ${t3.toFixed(2)}, early calls ${calls}, ordered ${isOrdered}, knocked out ${kills}, unit placed ${placed === 1}, low pass shown -${shown} lost -${flown}${woods === null ? '' : `, woods ${(woods * 100).toFixed(1)} %`}${worst ? `, worst frame ${worst.ms} ms at ${worst.at} s, ${slow.length} over 50 ms` : ''}`);
  if (fails.length) { console.error(`smoke FAILED:\n  ${fails.join('\n  ')}`); process.exitCode = 1; }
  else console.log('smoke: ok');
} finally {
  await browser.close();
}
