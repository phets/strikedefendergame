// A chapter unlocked from cold, in the check (a video game; the lead on #356, 2026-12-01: "unlocking a never-visited
// chapter is a moment the owner will see every playthrough"). The look's one file (dist/strikedefendergame-look.html,
// built by smoke:owner just before) opened from disk; a result opening a chapter whose seat was never turned to is
// rehearsed with the table's hook (window.__table.afterResult: the seat locked, made ready and the room warmed as
// prepare() does behind the result), then its unlocking asked for as open() asks: Lübeck from a fresh save, the Harz
// from a save with Geisa won. Fails when the unlock's beat starts more than BEAT_MS after it is asked for, when a frame
// waits longer than WAIT_FRAME_MS meanwhile, or on a page error; its timings and pictures (dist/unlock-*.png) reported.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

/** The longest the beat may take to start once asked for, ms, and the longest frame meanwhile, ms. */
const BEAT_MS = 300, WAIT_FRAME_MS = 100;
const file = resolve(process.argv[2] ?? 'dist/strikedefendergame-look.html');
if (!existsSync(file)) throw new Error(`unlockCheck: ${file} missing (smoke:owner builds it)`);
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const won = { won: true, stars: [true, true, true], bestKills: 10 };
/** The chapters unlocked: its seat, its name and the save it starts from (null: a fresh one). */
const CASES = [
  { seat: 1, name: 'luebeck', save: null },
  { seat: 2, name: 'harz', save: { version: 1, currency: 2000, unlocked: [], missions: Object.fromEntries(['geisa-1', 'geisa-2', 'geisa-3', 'geisa-4'].map(id => [id, won])) } },
];
const failures = [], lines = [];
try {
  for (const c of CASES) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await page.addInitScript(sv => { localStorage.clear(); if (sv) localStorage.setItem('strikedefender.progress.v1', JSON.stringify(sv)); }, c.save);
    await page.goto(pathToFileURL(file).href, { waitUntil: 'commit' });
    await page.waitForFunction(() => document.querySelector('[data-smoke="chapter"]') && window.__table?.afterResult, null, { timeout: 240000, polling: 100 });
    // Behind the result: made ready, timed (the player reads the result meanwhile).
    const readyMs = await page.evaluate(async k => { const t = performance.now(); return (await window.__table.afterResult(k)) - t; }, c.seat);
    // Asked for: until its beat starts (the camera out to the room), every frame's wait kept.
    const r = await page.evaluate(k => new Promise(done => {
      const t0 = performance.now(), gaps = [];
      let last = t0;
      const tick = now => {
        gaps.push(now - last); last = now;
        if (window.__table.view === 'room') { done({ beatMs: now - t0, worst: Math.max(0, ...gaps) }); return; }
        if (now - t0 > 20000) { done({ beatMs: Infinity, worst: Math.max(0, ...gaps) }); return; }
        requestAnimationFrame(tick);
      };
      window.__table.unlock(k);
      requestAnimationFrame(tick);
    }), c.seat);
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `dist/unlock-${c.name}.png` });
    lines.push(`${c.name}: made ready behind the result in ${(readyMs / 1000).toFixed(1)} s, its beat started ${Math.round(r.beatMs)} ms after asked, worst frame meanwhile ${Math.round(r.worst)} ms`);
    if (r.beatMs > BEAT_MS) failures.push(`${c.name}: the unlock's beat started ${Math.round(r.beatMs)} ms after it was asked for (at most ${BEAT_MS})`);
    if (r.worst > WAIT_FRAME_MS) failures.push(`${c.name}: a frame waited ${Math.round(r.worst)} ms before the unlock's beat (at most ${WAIT_FRAME_MS})`);
    for (const e of errors) failures.push(`${c.name}: ${e}`);
    await page.close();
  }
} finally { await browser.close(); }
console.log(`unlockCheck: ${lines.join('; ')}`);
if (failures.length) { console.error(`unlockCheck FAILED:\n  ${failures.join('\n  ')}`); process.exit(1); }
console.log('unlockCheck ok');
