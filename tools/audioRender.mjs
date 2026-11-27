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
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'release/audio';
if (!process.argv.includes('--levels')) mkdirSync(out, { recursive: true });

// The recorded clips as data URLs, decoded into each render's context (src/audio/clips.ts).
const CLIP_DIR = join('src', 'audio', 'clips');
const clipUrls = Object.fromEntries(readdirSync(CLIP_DIR).filter(f => f.endsWith('.ogg')).map(f => [f.slice(0, -4), `data:audio/ogg;base64,${readFileSync(join(CLIP_DIR, f)).toString('base64')}`]));
const entry = `
import { loadClips, playClip } from '../src/audio/clips';
const CLIPS = ${JSON.stringify(clipUrls)};
import * as sfx from '../src/audio/sfx';
import { blast, cookOff } from '../src/audio/blast';
import { EngineVoice, ENGINE_SOUNDS } from '../src/audio/engines';
import { dopplerOf, heardAt } from '../src/audio/hearing';
import { speak } from '../src/audio/radio';
import { latch } from '../src/audio/clicks';
import { Music } from '../src/audio/music';
const RATE = 44100;
/** The heavy bomber's carpet: 20 blasts 0.08 s apart, each after the first a follower (as src/audio/audio.ts plays them). */
function carpet(c, o, t) { for (let k = 0; k < 20; k++) blast(c, o, 60, t + k * 0.08, k > 0); }
/** Each render starts from the same seed (when seeded): its level does not depend on what rendered before it. */
let reseed = () => {};
function batteryFire(c, o, heavy, t) { sfx.battery(c, o, heavy, t); const far = sfx.filter(c, 'lowpass', heavy ? 700 : 1000); far.connect(o); playClip(c, far, 'fire-arty-', { t, rate: heavy ? 0.8 : 1, gain: heavy ? 0.55 : 0.45 }); }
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
const CALLS = [['checkIn', { kind: 'pilot', model: 'a10', asset: 'hog' }], ['ack', { kind: 'fac' }], ['offTarget', { kind: 'pilot', model: 'a10', asset: 'hog' }],
  ['checkIn', { kind: 'pilot', model: 'f16', asset: 'viper' }], ['takingFire', { kind: 'pilot', model: 'f16', asset: 'viper' }], ['lost', { kind: 'fac' }],
  ['shot', { kind: 'battery', asset: 'heavy' }], ['splash', { kind: 'battery', asset: 'heavy' }], ['wave', { kind: 'fac' }]];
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
  'impact-small': await oneShots(4, (c, o) => blast(c, o, 10, 0.1)), 'impact-mid': await oneShots(6, (c, o) => blast(c, o, 30, 0.1)), 'impact-big': await oneShots(8, (c, o) => blast(c, o, 80, 0.1)),
  'knockedOut': await oneShots(6, (c, o) => cookOff(c, o, 0.1)), 'shotDown': await oneShots(5, (c, o) => sfx.shotDown(c, o, 0.1)),
  'battery': await oneShots(4, (c, o) => batteryFire(c, o, true, 0.1)), 'aaMissile': await oneShots(4, (c, o) => sfx.aaMissile(c, o, 0.1)),
  'tankGun': await oneShots(2, (c, o) => sfx.ourShot(c, o, 'gun', 0.1)), 'tow': await oneShots(2, (c, o) => sfx.ourShot(c, o, 'tow', 0.1)),
  'earned': await oneShots(1, (c, o) => sfx.earned(c, o, 600, 0.1)), 'bought': await oneShots(1, (c, o) => sfx.bought(c, o, 0.1)),
  'ready': await oneShots(1, (c, o) => sfx.ready(c, o, 0.1)), 'denied': await oneShots(1, (c, o) => sfx.denied(c, o, 0.1)),
  'pause': await oneShots(1, (c, o) => sfx.pause(c, o, true, 0.1)), 'wave': await oneShots(4, (c, o) => sfx.wave(c, o, 0.1)),
  'alarm': await oneShots(2, (c, o) => sfx.alarm(c, o, 0.2, 0.1)), 'lost': await oneShots(5, (c, o) => sfx.lost(c, o, 0.1)),
  'coin': await oneShots(1, (c, o) => sfx.coin(c, o, 300, 0.1)), 'relay': await oneShots(1, (c, o) => sfx.relay(c, o, 0.1)),
  'purchase': await oneShots(1.5, (c, o) => sfx.purchase(c, o, 0.1)), 'positionHit': await oneShots(1, (c, o) => sfx.positionHit(c, o, 0.1)),
  'stamp': await oneShots(1, (c, o) => sfx.stamp(c, o, 0.1)), 'waveBeaten': await oneShots(1.5, (c, o) => sfx.waveBeaten(c, o, 0.1)),
  'clockTick': await oneShots(1, (c, o) => sfx.clockTick(c, o, true, 0.1)), 'starPing': await oneShots(1.5, (c, o) => sfx.starPing(c, o, 2, 0.1)),
  'starMet': await oneShots(1, (c, o) => sfx.starMet(c, o, 0.1)), 'starFailed': await oneShots(1, (c, o) => sfx.starFailed(c, o, 0.1)),
  'carpet': await oneShots(8, (c, o) => carpet(c, o, 0.1)),
  'launch-ours': await oneShots(4, (c, o) => playClip(c, o, 'launch-', { t: 0.1, take: 0, gain: 0.6 })),
  'aaMissile-rec': await oneShots(4, (c, o) => { sfx.aaMissile(c, o, 0.1); playClip(c, o, 'launch-', { t: 0.1, take: 0, rate: 0.7, gain: 0.6 }); }),
  'latch': await oneShots(1, (c, o) => latch(c, o, false, 0.1)),
  'gun-a10': await oneShots(4, (c, o) => playClip(c, o, 'gun-a10-', { t: 0.1, take: 0, gain: 0.9 })),
  'radio': await oneShots(3, (c, o) => speak(c, o, { kind: 'checkIn', speaker: { kind: 'fac' }, isUrgent: false }, 0.1)),
  'pass-a10': await pass('a10', 150, 160, 10), 'pass-f16': await pass('f16', 300, 220, 10), 'pass-f111': await pass('f111', 60, 250, 8),
  'pass-b52': await pass('b52', 3000, 220, 16), 'pass-f4g': await pass('f4g', 1000, 230, 12), 'pass-ah1': await pass('ah1', 30, 40, 12),
  'music-top': await score(20, () => 1),
}; RAW = false; return r; };
window.renderAll = async () => ({
  'hud-moments': await oneShots(14, (c, o) => { sfx.coin(c, o, 50, 0.3); sfx.coin(c, o, 600, 0.9); sfx.relay(c, o, 1.6); sfx.purchase(c, o, 2.3); sfx.positionHit(c, o, 3.6);
    sfx.waveBeaten(c, o, 4.6); for (let k = 10; k >= 1; k--) sfx.clockTick(c, o, k <= 3, 6.4 + (10 - k) * 0.5); sfx.stamp(c, o, 12); [0, 1, 2].forEach(k => sfx.starPing(c, o, k, 12.35 + 0.35 * k)); }),
  'music-build': await score(60, t => t / 50),
  'music-calm': await score(24, () => 0),
  'music-menu': await score(24, (t, m) => { m.menu(true); return 0; }),
  'music-stingers': await score(12, (t, m) => { if (Math.abs(t - 1) < 0.05) m.sting(true); if (Math.abs(t - 6.5) < 0.05) m.sting(false); return 0.5; }),
  'radio': await oneShots(22, (c, o) => { let t = 0.2; for (const [kind, speaker] of CALLS) t += speak(c, o, { kind, speaker, isUrgent: false }, t) + 0.5; }),
  'gun-a10': await oneShots(9, (c, o) => { playClip(c, o, 'gun-a10-', { t: 0.2, take: 0, gain: 0.9 }); playClip(c, o, 'gun-a10-', { t: 4.4, take: 1, gain: 0.9 }); playClip(c, o, 'gun-a10-', { t: 6.8, take: 2, gain: 0.9 }); }),
  'launches': await oneShots(9, (c, o) => { playClip(c, o, 'launch-', { t: 0.2, take: 0, gain: 0.6 }); playClip(c, o, 'launch-', { t: 4, take: 1, rate: 0.7, gain: 0.6 }); sfx.aaMissile(c, o, 4); }),
  'carpet': await oneShots(9, (c, o) => carpet(c, o, 0.2)),
  'stars': await oneShots(2, (c, o) => { sfx.starMet(c, o, 0.1); sfx.starFailed(c, o, 1); }),
  'epic-explosions': await oneShots(26, (c, o) => { [0.2, 0.45, 0.6, 0.9].forEach(t => blast(c, o, 8, t)); blast(c, o, 30, 2.2); blast(c, o, 80, 6); for (let k = 0; k < 8; k++) blast(c, o, 60, 11 + k * 0.32 + (k % 3) * 0.05); cookOff(c, o, 19); }),
  'battery-and-guns': await oneShots(9, (c, o) => { batteryFire(c, o, false, 0.2); batteryFire(c, o, true, 2.6); sfx.aaMissile(c, o, 5.2); sfx.ourShot(c, o, 'gun', 7.6); sfx.ourShot(c, o, 'tow', 8.2); }),
  'panels': await oneShots(12, (c, o) => { sfx.earned(c, o, 50, 0.2); sfx.earned(c, o, 600, 0.8); sfx.bought(c, o, 1.6); sfx.ready(c, o, 2.4); sfx.denied(c, o, 3.2); sfx.pause(c, o, true, 4); sfx.pause(c, o, false, 4.8); sfx.wave(c, o, 5.6); sfx.alarm(c, o, 0.2, 8.6); sfx.lost(c, o, 9.6); }),
  'pass-a10': await pass('a10', 150, 160, 10), 'pass-f16': await pass('f16', 300, 220, 10), 'pass-f111': await pass('f111', 60, 250, 8),
  'pass-b52': await pass('b52', 3000, 220, 16), 'pass-f4g': await pass('f4g', 1000, 230, 12), 'pass-ah1': await pass('ah1', 30, 40, 12),
});
`;
const bundle = await build({ stdin: { contents: entry, resolveDir: join(process.cwd(), 'tools'), loader: 'ts' }, bundle: true, write: false, format: 'iife' });
// The installed Chrome in headless mode, muted (as tools/smoke.mjs): nothing is played aloud.
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(CHROME ? { executablePath: CHROME } : {}) });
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
