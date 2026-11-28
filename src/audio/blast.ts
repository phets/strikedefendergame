/**
 * The explosions (a video game's audio), built to hit hard rather than to be real: each is layered from a sharp crack,
 * a heavy body, a sub-bass thump you feel (40 to 80 Hz, with harmonics so a laptop's speakers still carry it), a
 * debris rattle, and a long rolling tail echoing back off the valley's sides. The size sets every layer: a gun burst's
 * hits are short and dry, a bomb or missile is the full stack, and the heaviest roll on for seconds. A vehicle knocked
 * out adds a cook-off's pops and its fire's crackle.
 *
 * @module
 */
import balance from '../balance.json';
import { heaviestShellM, type Balance } from '../rules/battle';
import { playClip } from './clips';
import { filter, freeAfter, noise, noiseOf } from './sfx';

/** The heaviest blast, m: the heaviest shell's radius (src/rules/battle.ts heaviestShellM: it follows the balance table,
 * so the 203 mm always sounds the biggest). */
const LARGE_M = heaviestShellM(balance as unknown as Balance);

/** An explosion's size class, from its blast radius, m: a gun's hit, a bomb or missile, the heaviest. */
export function sizeOf(radius: number): 'small' | 'medium' | 'large' {
  return radius < 15 ? 'small' : radius < LARGE_M ? 'medium' : 'large';
}

/** How much of a size class's stack plays: 0.35 a gun's hit to 1.6 the heaviest (every large blast at the full 1.6). */
function scaleOf(radius: number): number {
  return radius >= LARGE_M ? 1.6 : Math.max(0.35, Math.min(1.6, radius / 35));
}

/** A shaper that adds odd harmonics to a low tone (the thump heard on small speakers). */
function harmonics(ctx: BaseAudioContext): WaveShaperNode {
  const w = ctx.createWaveShaper(), n = 1024, curve = new Float32Array(n);
  for (let k = 0; k < n; k++) { const x = (k / (n - 1)) * 2 - 1; curve[k] = Math.tanh(3 * x) / Math.tanh(3); }
  w.curve = curve;
  return w;
}

/** A gain enveloped: up to `peak` in `attackS`, down to silence over `decayS`. */
function env(ctx: BaseAudioContext, t: number, peak: number, attackS: number, decayS: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attackS);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attackS + decayS);
  return g;
}

/** A noise layer: `buf` at `rate` through `chain`, enveloped, into `out`. */
function layer(ctx: BaseAudioContext, out: AudioNode, o: { t: number; buf: AudioBuffer; rate?: number; chain: AudioNode[]; peak: number; attackS: number; decayS: number }): void {
  const src = noise(ctx, o.buf, o.rate ?? 1), e = env(ctx, o.t, o.peak, o.attackS, o.decayS);
  let at: AudioNode = src;
  for (const n of o.chain) { at.connect(n); at = n; }
  at.connect(e).connect(out);
  src.start(o.t, Math.random() * 1.5); src.stop(o.t + o.attackS + o.decayS + 0.05);
  src.onended = () => e.disconnect();
}

/** The sub-bass thump: a sine falling from `hz0` to 38 Hz, driven into harmonics. */
function thump(ctx: BaseAudioContext, out: AudioNode, t: number, hz0: number, peak: number, decayS: number): void {
  const o = ctx.createOscillator(), drive = ctx.createGain(), shaper = harmonics(ctx), e = env(ctx, t, peak, 0.004, decayS);
  o.frequency.setValueAtTime(hz0, t); o.frequency.exponentialRampToValueAtTime(38, t + decayS);
  drive.gain.value = 2.2;
  o.connect(drive).connect(shaper).connect(filter(ctx, 'lowpass', 260)).connect(e).connect(out);
  o.start(t); o.stop(t + decayS + 0.1);
  o.onended = () => e.disconnect();
}

/** The valley's echoes: the tail sent back late, darker each time (three walls at 0.35, 0.8 and 1.5 s). */
function valley(ctx: BaseAudioContext, out: AudioNode, level: number): AudioNode {
  const send = ctx.createGain();
  for (const [s, g, hz] of [[0.35, 0.45, 1400], [0.8, 0.3, 900], [1.5, 0.2, 600]] as const) {
    const d = ctx.createDelay(2), lp = filter(ctx, 'lowpass', hz), gain = ctx.createGain();
    d.delayTime.value = s; gain.gain.value = g * level;
    send.connect(d).connect(lp).connect(gain).connect(out);
  }
  return send;
}

/** A blast's own output: driven into a soft clip, so it is as loud as it can be and its peaks stay under -1 dBFS. */
function saturated(ctx: BaseAudioContext, to: AudioNode, drive0 = 0.45): AudioNode {
  const drive = ctx.createGain(), clip = harmonics(ctx), trim = ctx.createGain();
  drive.gain.value = drive0; trim.gain.value = 0.85;
  drive.connect(clip).connect(trim).connect(to);
  // Freed once its longest tail (the valley's last echo of the heaviest) has surely ended.
  freeAfter(ctx, trim, 12);
  return drive;
}

/** The recorded blast of size class `size` into `out` at `t` (src/audio/clips.ts): a gun's hit a short take sped up, a
 * bomb a take with a slower one under it for weight, the heaviest the long rolling take with a deep one under it.
 * False while the clips are not yet decoded. */
function recorded(ctx: BaseAudioContext, out: AudioNode, size: 'small' | 'medium' | 'large', t: number): boolean {
  if (size === 'small') return playClip(ctx, out, SHORT[Math.floor(Math.random() * SHORT.length)]!, { t, rate: 1.3 + Math.random() * 0.2, gain: 0.5 });
  if (size === 'medium') {
    const r = 0.9 + Math.random() * 0.15;
    return playClip(ctx, out, 'boom-', { t, rate: r, gain: 1.2 }) && playClip(ctx, out, 'boom-a', { t: t + 0.02, rate: r * 0.7, gain: 0.8 });
  }
  return playClip(ctx, out, 'boom-e', { t, rate: 0.8, gain: 1.2 }) && playClip(ctx, out, 'boom-a', { t: t + 0.03, rate: 0.6, gain: 0.9 });
}

/** The short takes, for a gun's hits. */
const SHORT = ['boom-b', 'boom-c', 'boom-d'] as const;

/** A ripple's later blasts' level into their clip (the first's 0.45): twenty of them overlap in a carpet. */
const FOLLOWER_DRIVE = 0.1;

/** An explosion of blast radius `radius`, m, into `out` at `t`. */
export function blast(ctx: BaseAudioContext, to: AudioNode, radius: number, t = ctx.currentTime, isFollower = false): void {
  const { white, brown } = noiseOf(ctx), k = scaleOf(radius), size = sizeOf(radius), out = saturated(ctx, to, isFollower ? FOLLOWER_DRIVE : 0.45);
  const echo = size === 'small' || isFollower ? null : valley(ctx, out, size === 'large' ? 1 : 0.7);
  const wet = (n: AudioNode) => { if (echo) n.connect(echo); return n; };
  const body = wet(ctx.createGain()); body.connect(out);
  // The crack and the body: a real explosion recorded, pitched down with the size (else their synthesis).
  if (!recorded(ctx, body, size, t)) {
    layer(ctx, out, { t, buf: white, chain: [filter(ctx, 'highpass', 1800)], peak: 0.9, attackS: 0.001, decayS: 0.05 + 0.03 * k });
    layer(ctx, body, { t, buf: white, chain: [filter(ctx, 'bandpass', 1400 / Math.sqrt(k), 0.7)], peak: 0.7, attackS: 0.002, decayS: 0.18 * k + 0.06 });
    layer(ctx, body, { t, buf: brown, rate: 1 / Math.sqrt(k), chain: [filter(ctx, 'lowpass', 1500 / k)], peak: 1.4, attackS: 0.006, decayS: 0.5 * k + 0.25 });
  }
  // The thump you feel (a ripple's later blasts leave it to the first: twenty sines in phase would only clip).
  if (!isFollower) thump(ctx, out, t, size === 'small' ? 95 : 80, 0.9 * Math.min(1.2, k + 0.3), 0.3 + 0.45 * k);
  // A ripple's later blasts: their own crack and thump, the first one's echoes and thunder carrying them all.
  if (size === 'small' || isFollower) return;
  // The debris: earth and metal raining back, a rattle that thins.
  layer(ctx, out, { t: t + 0.12, buf: white, rate: 0.6, chain: [filter(ctx, 'bandpass', 3000, 2), filter(ctx, 'highpass', 1200)], peak: 0.18 * k, attackS: 0.08, decayS: 1.2 * k });
  // The rolling tail: low thunder swelling and dying away.
  layer(ctx, body, { t: t + 0.08, buf: brown, rate: 0.4, chain: [filter(ctx, 'lowpass', 300)], peak: 0.9 * k, attackS: 0.25, decayS: 2.2 * k + 0.8 });
  if (size === 'large') {
    // The heaviest roll on: two more swells of thunder, the blast's own reports off the hills.
    for (const [dt, g] of [[0.6, 0.6], [1.4, 0.4]] as const) layer(ctx, body, { t: t + dt, buf: brown, rate: 0.35, chain: [filter(ctx, 'lowpass', 220)], peak: g * k, attackS: 0.3, decayS: 2.4 });
  }
}

/** A vehicle knocked out: its blast, then a cook-off's pops and its fire's crackle. */
export function cookOff(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  const { white } = noiseOf(ctx);
  blast(ctx, out, 25, t);
  // The wreck flaring again, 0.7 s after (the picture's second pop).
  blast(ctx, out, 10, t + 0.7, true);
  // The ammunition cooking off: sharp pops, irregular, for about two seconds.
  for (let n = 0; n < 7; n++) {
    // The first pop as the wreck flares again (the picture's, 0.7 s after), the rest irregular after it.
    const at = n === 0 ? t + 0.7 : t + 0.75 + n * 0.22 + Math.random() * 0.18;
    layer(ctx, out, { t: at, buf: white, chain: [filter(ctx, 'bandpass', 900 + Math.random() * 1600, 1.2)], peak: 0.2 + Math.random() * 0.2, attackS: 0.001, decayS: 0.06 + Math.random() * 0.05 });
  }
  // The fire: a soft crackle that burns for four seconds.
  for (let n = 0; n < 30; n++) {
    const at = t + 0.4 + Math.random() * 4;
    layer(ctx, out, { t: at, buf: white, chain: [filter(ctx, 'highpass', 2500)], peak: 0.05 + Math.random() * 0.06, attackS: 0.0008, decayS: 0.012 });
  }
}
