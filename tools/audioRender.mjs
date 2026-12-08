/**
 * Renders the game's sounds to WAV files without playing them aloud (a video game's audio): the audio's modules
 * bundled with esbuild, run in headless Chromium in an OfflineAudioContext, each sound written to `<out>/audio-*.wav`.
 * An aircraft's pass is flown past a listener on the ground (its level, pan and Doppler set as it goes).
 * Usage: node tools/audioRender.mjs <out folder>; with --levels, each sound alone, unlimited, its peak and loudest
 * 0.4 s (dBFS) printed as JSON instead.
 *
 * @module
 */
import { build } from 'esbuild';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser } from './lib/lookPage.mjs';

const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'release/audio';
if (!process.argv.includes('--levels')) mkdirSync(out, { recursive: true });

// The recorded clips as data URLs, decoded into each render's context (src/audio/clips.ts).
const CLIP_DIR = join('src', 'audio', 'clips');
const clipUrls = Object.fromEntries(readdirSync(CLIP_DIR).filter(f => f.endsWith('.ogg')).map(f => [f.slice(0, -4), `data:audio/ogg;base64,${readFileSync(join(CLIP_DIR, f)).toString('base64')}`]));
const entry = `
import { loadClips, playClip } from '../src/audio/clips';
const CLIPS = ${JSON.stringify(clipUrls)};
import * as sfx from '../src/audio/sfx';
import { playBlast, playCookOff } from '../src/audio/blast';
import { EngineVoice, ENGINE_SOUNDS } from '../src/audio/engines';
import { dopplerOf, heardAt } from '../src/audio/hearing';
import { playLatch } from '../src/audio/clicks';
import { playCanopySnap, playFlagUp, playTouchdown } from '../src/audio/para';
import { playTableMove } from '../src/audio/tableMove';
import { Music } from '../src/audio/music';
const RATE = 44100;
/** The heavy bomber's carpet: 20 blasts 0.08 s apart, each after the first a follower (as src/audio/audio.ts plays them). */
function carpet(c, o, t) { for (let k = 0; k < 20; k++) playBlast(c, o, 60, t + k * 0.08, k > 0); }
/** Each render starts from the same seed (when seeded): its level does not depend on what rendered before it. */
let reseed = () => {};
function batteryFire(c, o, heavy, t) { sfx.playBattery(c, o, heavy, t); const far = sfx.makeFilter(c, 'lowpass', heavy ? 700 : 1000); far.connect(o); playClip(c, far, 'fire-arty-', { t, rate: heavy ? 0.8 : 1, gain: heavy ? 0.55 : 0.45 }); }
function wav(buf) {
  const n = buf.length, ch = buf.numberOfChannels, data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); data.setUint16(22, ch, true); data.setUint32(24, RATE, true); data.setUint32(28, RATE * ch * 2, true);
  data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true); w(36, 'data'); data.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) data.setInt16(44 + (i * ch + c) * 2, Math.max(-1, Math.min(1, chans[c][i])) * 32767, true);
  let s = ''; const b = new Uint8Array(data.buffer); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function levelsOf(buf) {
  const x = buf.getChannelData(0), y = buf.getChannelData(1), w = Math.floor(RATE * 0.4);
  let peak = 0, loud = 0, acc = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (x[i] * x[i] + y[i] * y[i]) / 2; peak = Math.max(peak, Math.abs(x[i]), Math.abs(y[i])); acc += v;
    if (i >= w) { const u = x[i - w], z = y[i - w]; acc -= (u * u + z * z) / 2; }
    if (i >= w - 1) loud = Math.max(loud, acc / w);
  }
  return { peakDb: 20 * Math.log10(peak + 1e-9), loudDb: 10 * Math.log10(loud + 1e-12) };
}
let RAW = false;
function mixer(ctx) {
  if (RAW) { const g = ctx.createGain(); g.connect(ctx.destination); return g; } const g = ctx.createGain(); const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -6; lim.ratio.value = 20; g.connect(lim).connect(ctx.destination); return g; }
const done = buf => (RAW ? levelsOf(buf) : wav(buf));
async function oneShots(lenS, play) { reseed(); const ctx = new OfflineAudioContext(2, RATE * lenS, RATE); await loadClips(ctx, CLIPS); play(ctx, mixer(ctx)); return done(await ctx.startRendering()); }
async function pass(model, height, speed, lenS) {
  reseed();
  const ctx = new OfflineAudioContext(2, RATE * lenS, RATE), out = mixer(ctx), sound = ENGINE_SOUNDS[model];
  const ear = { eye: { x: 0, y: 0, z: 2 }, right: { x: 1, y: 0 }, at: { x: 0, y: 300, z: 0 } };
  await loadClips(ctx, CLIPS);
  const voice = new EngineVoice(ctx, sound, out);
  let last = null;
  for (let t = 0; t < lenS; t += 0.05) {
    ctx.suspend(t).then(() => {
      // Flown west to east 300 m ahead of the listener, overhead at the middle of the clip.
      const p = { x: speed * (t - lenS / 2), y: 300, z: height }, h = heardAt(ear, p, sound.refM);
      const pitch = last === null ? 1 : dopplerOf(last, h.distM, 0.05); last = h.distM;
      voice.set(h.gain, h.pan, h.lowHz, pitch, 0.03); ctx.resume();
    });
  }
  return done(await ctx.startRendering());
}
async function score(lenS, mood) {
  const ctx = new OfflineAudioContext(2, RATE * lenS, RATE), m = new Music(ctx, mixer(ctx));
  for (let t = 0; t < lenS; t += 0.1) ctx.suspend(t).then(() => { const d = mood(t, m); if (d !== null) for (let k = 0; k < 5; k++) m.setMood({ danger: d }); m.tick(); ctx.resume(); });
  return done(await ctx.startRendering());
}
// Each sound alone, unlimited, for its level (tests/audioLevels.test.ts checks them against src/audio/levels.ts).
window.measureAll = async () => {
  // Seeded, so the noises start at the same offsets every run and the levels are the same each time.
  let seed = 7; Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); reseed = () => { seed = 7; };
  RAW = true; const r = {
  'impact-small': await oneShots(4, (c, o) => playBlast(c, o, 10, 0.1)), 'impact-mid': await oneShots(6, (c, o) => playBlast(c, o, 30, 0.1)), 'impact-big': await oneShots(8, (c, o) => playBlast(c, o, 80, 0.1)),
  'knockedOut': await oneShots(6, (c, o) => playCookOff(c, o, 0.1)), 'shotDown': await oneShots(5, (c, o) => sfx.playShotDown(c, o, 0.1)),
  'battery': await oneShots(4, (c, o) => batteryFire(c, o, true, 0.1)), 'aaMissile': await oneShots(4, (c, o) => sfx.playAaMissile(c, o, 0.1)),
  'tankGun': await oneShots(2, (c, o) => sfx.playOurShot(c, o, 'gun', 0.1)), 'tow': await oneShots(2, (c, o) => sfx.playOurShot(c, o, 'tow', 0.1)),
  'earned': await oneShots(1, (c, o) => sfx.playEarned(c, o, 600, 0.1)), 'bought': await oneShots(1, (c, o) => sfx.playBought(c, o, 0.1)),
  'ready': await oneShots(1, (c, o) => sfx.playReady(c, o, 0.1)), 'denied': await oneShots(1, (c, o) => sfx.playDenied(c, o, 0.1)),
  'pause': await oneShots(1, (c, o) => sfx.playPause(c, o, true, 0.1)), 'wave': await oneShots(4, (c, o) => sfx.playWave(c, o, 0.1)),
  'alarm': await oneShots(2, (c, o) => sfx.playAlarm(c, o, 0.2, 0.1)), 'lost': await oneShots(5, (c, o) => sfx.playLost(c, o, 0.1)),
  'coin': await oneShots(1, (c, o) => sfx.playCoin(c, o, 300, 0.1)), 'relay': await oneShots(1, (c, o) => sfx.playRelay(c, o, 0.1)),
  'purchase': await oneShots(1.5, (c, o) => sfx.playPurchase(c, o, 0.1)), 'positionHit': await oneShots(1, (c, o) => sfx.playPositionHit(c, o, 0.1)),
  'stamp': await oneShots(1, (c, o) => sfx.playStamp(c, o, 0.1)), 'waveBeaten': await oneShots(1.5, (c, o) => sfx.playWaveBeaten(c, o, 0.1)),
  'clockTick': await oneShots(1, (c, o) => sfx.playClockTick(c, o, true, 0.1)), 'starPing': await oneShots(1.5, (c, o) => sfx.playStarPing(c, o, 2, 0.1)),
  'starMet': await oneShots(1, (c, o) => sfx.playStarMet(c, o, 0.1)), 'starFailed': await oneShots(1, (c, o) => sfx.playStarFailed(c, o, 0.1)),
  'carpet': await oneShots(8, (c, o) => carpet(c, o, 0.1)),
  'whoosh': await oneShots(2, (c, o) => sfx.playWhoosh(c, o, 1, 0.9)),
  'launch-ours': await oneShots(4, (c, o) => playClip(c, o, 'launch-', { t: 0.1, take: 0, gain: 0.6 })),
  // The endless table's mechanism as the chooser plays it (src/audio/tableMove.ts): its sand map rising and sinking.
  'table-rise': await oneShots(3, (c, o) => playTableMove(c, o, 'rise', 0.1)), 'table-sink': await oneShots(3, (c, o) => playTableMove(c, o, 'sink', 0.1)),
  'aaMissile-rec': await oneShots(4, (c, o) => { sfx.playAaMissile(c, o, 0.1); playClip(c, o, 'launch-', { t: 0.1, take: 0, rate: 0.7, gain: 0.6 }); }),
  'latch': await oneShots(1, (c, o) => playLatch(c, o, false, 0.1)),
  'gun-a10': await oneShots(4, (c, o) => playClip(c, o, 'gun-a10-', { t: 0.1, take: 0, gain: 0.7 })),
  'pass-a10': await pass('a10', 150, 160, 10), 'pass-f16': await pass('f16', 300, 220, 10), 'pass-f111': await pass('f111', 60, 250, 8),
  'pass-b52': await pass('b52', 3000, 220, 16), 'pass-f4g': await pass('f4g', 1000, 230, 12), 'pass-ah1': await pass('ah1', 30, 40, 12),
  'pass-c130': await pass('c130', 180, 140, 14),
  'para-snap': await oneShots(2, (c, o) => playCanopySnap(c, o, 0.1)), 'para-land': await oneShots(2, (c, o) => playTouchdown(c, o, 0.1)), 'para-flag': await oneShots(2, (c, o) => playFlagUp(c, o, 0.1)),
  'music-top': await score(20, () => 1),
}; RAW = false; return r; };
window.renderAll = async () => ({
  'hud-moments': await oneShots(14, (c, o) => { sfx.playCoin(c, o, 50, 0.3); sfx.playCoin(c, o, 600, 0.9); sfx.playRelay(c, o, 1.6); sfx.playPurchase(c, o, 2.3); sfx.playPositionHit(c, o, 3.6);
    sfx.playWaveBeaten(c, o, 4.6); for (let k = 10; k >= 1; k--) sfx.playClockTick(c, o, k <= 3, 6.4 + (10 - k) * 0.5); sfx.playStamp(c, o, 12); [0, 1, 2].forEach(k => sfx.playStarPing(c, o, k, 12.35 + 0.35 * k)); }),
  'music-build': await score(60, t => t / 50),
  'music-calm': await score(24, () => 0),
  'music-menu': await score(24, (t, m) => { m.menu(true); return 0; }),
  'music-stingers': await score(12, (t, m) => { if (Math.abs(t - 1) < 0.05) m.sting(true); if (Math.abs(t - 6.5) < 0.05) m.sting(false); return 0.5; }),
  'gun-a10': await oneShots(9, (c, o) => { playClip(c, o, 'gun-a10-', { t: 0.2, take: 0, gain: 0.7 }); playClip(c, o, 'gun-a10-', { t: 4.4, take: 1, gain: 0.7 }); playClip(c, o, 'gun-a10-', { t: 6.8, take: 2, gain: 0.7 }); }),
  'launches': await oneShots(9, (c, o) => { playClip(c, o, 'launch-', { t: 0.2, take: 0, gain: 0.6 }); playClip(c, o, 'launch-', { t: 4, take: 1, rate: 0.7, gain: 0.6 }); sfx.playAaMissile(c, o, 4); }),
  'carpet': await oneShots(9, (c, o) => carpet(c, o, 0.2)),
  'whoosh': await oneShots(4, (c, o) => { sfx.playWhoosh(c, o, -1, 1); sfx.playWhoosh(c, o, 1, 2.8); }),
  'stars': await oneShots(2, (c, o) => { sfx.playStarMet(c, o, 0.1); sfx.playStarFailed(c, o, 1); }),
  'epic-explosions': await oneShots(26, (c, o) => { [0.2, 0.45, 0.6, 0.9].forEach(t => playBlast(c, o, 8, t)); playBlast(c, o, 30, 2.2); playBlast(c, o, 80, 6); for (let k = 0; k < 8; k++) playBlast(c, o, 60, 11 + k * 0.32 + (k % 3) * 0.05); playCookOff(c, o, 19); }),
  'battery-and-guns': await oneShots(9, (c, o) => { batteryFire(c, o, false, 0.2); batteryFire(c, o, true, 2.6); sfx.playAaMissile(c, o, 5.2); sfx.playOurShot(c, o, 'gun', 7.6); sfx.playOurShot(c, o, 'tow', 8.2); }),
  'panels': await oneShots(12, (c, o) => { sfx.playEarned(c, o, 50, 0.2); sfx.playEarned(c, o, 600, 0.8); sfx.playBought(c, o, 1.6); sfx.playReady(c, o, 2.4); sfx.playDenied(c, o, 3.2); sfx.playPause(c, o, true, 4); sfx.playPause(c, o, false, 4.8); sfx.playWave(c, o, 5.6); sfx.playAlarm(c, o, 0.2, 8.6); sfx.playLost(c, o, 9.6); }),
  'pass-a10': await pass('a10', 150, 160, 10), 'pass-f16': await pass('f16', 300, 220, 10), 'pass-f111': await pass('f111', 60, 250, 8),
  'pass-b52': await pass('b52', 3000, 220, 16), 'pass-f4g': await pass('f4g', 1000, 230, 12), 'pass-ah1': await pass('ah1', 30, 40, 12),
  'pass-c130': await pass('c130', 180, 140, 14),
  // A canopy gliding near the camera: its flutter alone, 4 s.
  'canopy-glide': await oneShots(4, (c, o) => new EngineVoice(c, ENGINE_SOUNDS.canopy, o).set(1, 0, 18000, 1, 0.01)),
  'paratroopers': await oneShots(6, (c, o) => { playCanopySnap(c, o, 0.2); playCanopySnap(c, o, 0.9); playTouchdown(c, o, 2.4); playFlagUp(c, o, 4); }),
});
`;
const bundle = await build({ stdin: { contents: entry, resolveDir: join(process.cwd(), 'tools'), loader: 'ts' }, bundle: true, write: false, format: 'iife' });
// The installed Chrome in headless mode, muted (as tools/smoke.mjs): nothing is played aloud.
const browser = await launchBrowser([], { gpu: false });
try {
  const page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  if (process.argv.includes('--levels')) {
    const levels = await page.evaluate(() => window.measureAll());
    console.log(JSON.stringify(levels));
    process.exit(0);
  }
  const files = await page.evaluate(() => window.renderAll());
  for (const [name, b64] of Object.entries(files)) writeFileSync(join(out, `audio-${name}.wav`), Buffer.from(b64, 'base64'));
  console.log(`wrote ${Object.keys(files).length} files to ${out}`);
} finally { await browser.close(); }
