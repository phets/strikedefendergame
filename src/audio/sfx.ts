/**
 * The one-shot effects, synthesised with Web Audio (a video game's audio; nothing downloaded): impacts by size, a
 * battery firing far off, an anti-aircraft missile's launch, a vehicle knocked out, our TOW and tank gun, and the
 * panels' sounds (money, a purchase, an asset ready, cannot afford, pause in and out, a wave coming, the alarm of the
 * position hit, the battle lost). Each plays into the node it is given (a panned, distance-set chain for the world's
 * sounds, the effects bus for the panels') and frees itself when it ends.
 *
 * @module
 */

/** A shared noise buffer per context: 2 s of white noise (and its brown, integrated, twin). */
const noises = new WeakMap<BaseAudioContext, { white: AudioBuffer; brown: AudioBuffer }>();

/** The context's noise buffers, made once. */
export function noiseOf(ctx: BaseAudioContext): { white: AudioBuffer; brown: AudioBuffer } {
  let n = noises.get(ctx);
  if (n) return n;
  const len = ctx.sampleRate * 2, white = ctx.createBuffer(1, len, ctx.sampleRate), brown = ctx.createBuffer(1, len, ctx.sampleRate);
  const w = white.getChannelData(0), b = brown.getChannelData(0);
  let last = 0, seed = 12345;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    w[i] = seed / 2147483648 - 1;
    last = (last + 0.02 * w[i]!) / 1.02;
    b[i] = last * 3.5;
  }
  noises.set(ctx, n = { white, brown });
  return n;
}

/** A noise source from `buf`, looping, at playback `rate`. */
export function noise(ctx: BaseAudioContext, buf: AudioBuffer, rate = 1): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
  return s;
}

/** A filter of `type` at `hz` (quality `q`). */
export function filter(ctx: BaseAudioContext, type: BiquadFilterType, hz: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = hz; f.Q.value = q;
  return f;
}

/** An envelope: a gain rising to `peak` in `attackS`, then falling to silence over `decayS` (exponentially). */
function env(ctx: BaseAudioContext, t: number, peak: number, attackS: number, decayS: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attackS);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attackS + decayS);
  return g;
}

/** Noise through `chain` into `out`, enveloped, started at `t`, freed after `lenS`. */
function burstOf(ctx: BaseAudioContext, out: AudioNode, o: { t: number; buf: AudioBuffer; rate?: number; chain: AudioNode[]; peak: number; attackS: number; decayS: number }): void {
  const src = noise(ctx, o.buf, o.rate ?? 1), e = env(ctx, o.t, o.peak, o.attackS, o.decayS);
  let at: AudioNode = src;
  for (const n of o.chain) { at.connect(n); at = n; }
  at.connect(e).connect(out);
  src.start(o.t, Math.random() * 1.5);
  src.stop(o.t + o.attackS + o.decayS + 0.05);
  src.onended = () => e.disconnect();
}

/** A tone of `type` gliding from `hz0` to `hz1`, enveloped, into `out`. */
function tone(ctx: BaseAudioContext, out: AudioNode, o: { t: number; type: OscillatorType; hz0: number; hz1: number; peak: number; attackS: number; decayS: number }): void {
  const osc = ctx.createOscillator(), e = env(ctx, o.t, o.peak, o.attackS, o.decayS), end = o.t + o.attackS + o.decayS;
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.hz0, o.t);
  osc.frequency.exponentialRampToValueAtTime(o.hz1, end);
  osc.connect(e).connect(out);
  osc.start(o.t);
  osc.stop(end + 0.05);
  osc.onended = () => e.disconnect();
}

/** Disconnects `node` `afterS` from now on the audio's own clock (a silent source's end), not the page's timers: an
 * offline render runs faster or slower than real time, and a timer would cut a sound short under load. */
export function freeAfter(ctx: BaseAudioContext, node: AudioNode, afterS: number): void {
  const c = ctx.createConstantSource();
  c.offset.value = 0; c.connect(node);
  c.start(); c.stop(ctx.currentTime + afterS);
  c.onended = () => node.disconnect();
}

/** A gain of `level` into `out` for one sound, freed once it has surely ended (the trims of src/audio/levels.ts). */
function trimmed(ctx: BaseAudioContext, out: AudioNode, level: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = level; g.connect(out);
  freeAfter(ctx, g, 10);
  return g;
}

/** A bomb or shell landing, `radius` its area, m: a crack, a body and a long rolling tail, bigger and lower with size. */
export function impact(ctx: BaseAudioContext, to: AudioNode, radius: number, t = ctx.currentTime): void {
  const out = trimmed(ctx, to, 0.5);
  const { white, brown } = noiseOf(ctx), size = Math.max(0.3, Math.min(3, radius / 30));
  burstOf(ctx, out, { t, buf: white, chain: [filter(ctx, 'bandpass', 2500 / Math.sqrt(size), 0.6)], peak: 0.5, attackS: 0.003, decayS: 0.12 });
  burstOf(ctx, out, { t, buf: brown, rate: 1 / Math.sqrt(size), chain: [filter(ctx, 'lowpass', 900 / size)], peak: 1.1, attackS: 0.01, decayS: 0.6 * size + 0.4 });
  burstOf(ctx, out, { t: t + 0.05, buf: brown, rate: 0.5, chain: [filter(ctx, 'lowpass', 220)], peak: 0.6 * Math.min(1.5, size), attackS: 0.15, decayS: 1.8 * size + 0.8 });
  tone(ctx, out, { t, type: 'sine', hz0: 90 / Math.sqrt(size), hz1: 30, peak: 0.7, attackS: 0.005, decayS: 0.35 * size + 0.2 });
}

/** A battery's guns firing beyond the map: a deep far thud, `heavy` the bigger guns (three of them, a little apart). */
export function battery(ctx: BaseAudioContext, out: AudioNode, heavy: boolean, t = ctx.currentTime): void {
  const { brown } = noiseOf(ctx);
  for (let k = 0; k < 3; k++) {
    const at = t + k * (0.25 + 0.15 * k);
    burstOf(ctx, out, { t: at, buf: brown, rate: heavy ? 0.45 : 0.7, chain: [filter(ctx, 'lowpass', heavy ? 160 : 260)], peak: heavy ? 0.7 : 0.5, attackS: 0.02, decayS: heavy ? 1.6 : 1 });
    tone(ctx, out, { t: at, type: 'sine', hz0: heavy ? 55 : 75, hz1: 28, peak: 0.4, attackS: 0.01, decayS: 0.5 });
  }
}

/** An anti-aircraft missile's launch: a hard crack and a tearing rocket motor fading up and away. */
export function aaMissile(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  const { white } = noiseOf(ctx), bp = filter(ctx, 'bandpass', 1200, 0.8);
  bp.frequency.setValueAtTime(700, t);
  bp.frequency.exponentialRampToValueAtTime(2600, t + 2.5);
  burstOf(ctx, out, { t, buf: white, chain: [filter(ctx, 'highpass', 600)], peak: 0.4, attackS: 0.002, decayS: 0.1 });
  burstOf(ctx, out, { t, buf: white, chain: [bp], peak: 0.45, attackS: 0.06, decayS: 2.6 });
}

/** An aircraft hit and going down: a hard crack and its engine's falling, failing whine. */
export function shotDown(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  impact(ctx, out, 12, t);
  tone(ctx, out, { t: t + 0.1, type: 'sawtooth', hz0: 1400, hz1: 180, peak: 0.12, attackS: 0.05, decayS: 3.6 });
  const { white } = noiseOf(ctx), bp = filter(ctx, 'bandpass', 2000, 1.5);
  bp.frequency.setValueAtTime(2400, t); bp.frequency.exponentialRampToValueAtTime(400, t + 3.8);
  burstOf(ctx, out, { t: t + 0.1, buf: white, chain: [bp], peak: 0.3, attackS: 0.2, decayS: 3.5 });
}

/** A vehicle knocked out: its ammunition going, a heavy blast with crackling after. */
export function knockedOut(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  impact(ctx, out, 20, t);
  const { white } = noiseOf(ctx);
  for (let k = 0; k < 7; k++) burstOf(ctx, out, { t: t + 0.4 + k * 0.17 + 0.1 * Math.sin(k * 7), buf: white, chain: [filter(ctx, 'bandpass', 1500 + 400 * (k % 3), 1.5)], peak: 0.15, attackS: 0.002, decayS: 0.06 });
}

/** One of ours firing: the tank's gun (a hard, short blast) or the Bradley's TOW (a pop and a hiss going away). */
export function ourShot(ctx: BaseAudioContext, to: AudioNode, weapon: 'tow' | 'gun', t = ctx.currentTime): void {
  const { white, brown } = noiseOf(ctx);
  if (weapon === 'gun') {
    const out = trimmed(ctx, to, 0.6);
    burstOf(ctx, out, { t, buf: white, chain: [filter(ctx, 'lowpass', 3000)], peak: 0.9, attackS: 0.002, decayS: 0.18 });
    burstOf(ctx, out, { t, buf: brown, chain: [filter(ctx, 'lowpass', 400)], peak: 0.9, attackS: 0.005, decayS: 0.7 });
    return;
  }
  const out = to;
  burstOf(ctx, out, { t, buf: brown, chain: [filter(ctx, 'lowpass', 700)], peak: 0.6, attackS: 0.004, decayS: 0.15 });
  burstOf(ctx, out, { t: t + 0.05, buf: white, chain: [filter(ctx, 'bandpass', 3000, 1)], peak: 0.3, attackS: 0.05, decayS: 1.4 });
}

/** The money coming in: a small bright tick (two for a bigger sum). */
export function earned(ctx: BaseAudioContext, out: AudioNode, amount: number, t = ctx.currentTime): void {
  const n = amount >= 500 ? 3 : amount >= 100 ? 2 : 1;
  for (let k = 0; k < n; k++) tone(ctx, out, { t: t + k * 0.07, type: 'triangle', hz0: 1760 + 220 * k, hz1: 1700 + 220 * k, peak: 0.12, attackS: 0.002, decayS: 0.09 });
}

/** A purchase: the register's two notes, down. */
export function bought(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  tone(ctx, out, { t, type: 'square', hz0: 660, hz1: 660, peak: 0.07, attackS: 0.003, decayS: 0.08 });
  tone(ctx, out, { t: t + 0.09, type: 'square', hz0: 440, hz1: 440, peak: 0.07, attackS: 0.003, decayS: 0.16 });
}

/** An asset ready again: a clean rising pair, like a panel's lamp coming on. */
export function ready(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  tone(ctx, out, { t, type: 'sine', hz0: 880, hz1: 880, peak: 0.13, attackS: 0.004, decayS: 0.12 });
  tone(ctx, out, { t: t + 0.1, type: 'sine', hz0: 1320, hz1: 1320, peak: 0.13, attackS: 0.004, decayS: 0.25 });
}

/** Cannot afford it, or cannot do it: a short low buzz. */
export function denied(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  tone(ctx, out, { t, type: 'sawtooth', hz0: 140, hz1: 120, peak: 0.08, attackS: 0.005, decayS: 0.18 });
}

/** The pause in (a switch thrown, a falling sigh) or out (the same, rising). */
export function pause(ctx: BaseAudioContext, out: AudioNode, isPaused: boolean, t = ctx.currentTime): void {
  const { white } = noiseOf(ctx);
  burstOf(ctx, out, { t, buf: white, chain: [filter(ctx, 'bandpass', 4000, 2)], peak: 0.15, attackS: 0.001, decayS: 0.03 });
  tone(ctx, out, { t, type: 'sine', hz0: isPaused ? 600 : 300, hz1: isPaused ? 300 : 600, peak: 0.1, attackS: 0.01, decayS: 0.22 });
}

/** A wave coming: a distant air-raid-like siren swell, low. */
export function wave(ctx: BaseAudioContext, to: AudioNode, t = ctx.currentTime): void {
  const out = trimmed(ctx, to, 0.5);
  tone(ctx, out, { t, type: 'triangle', hz0: 220, hz1: 440, peak: 0.12, attackS: 1.2, decayS: 1.6 });
  tone(ctx, out, { t, type: 'triangle', hz0: 222, hz1: 445, peak: 0.08, attackS: 1.2, decayS: 1.6 });
}

/** The position hit: a klaxon that is felt (two hard low pulses), more urgent as its hold runs out. */
export function alarm(ctx: BaseAudioContext, to: AudioNode, share: number, t = ctx.currentTime): void {
  const out = trimmed(ctx, to, 0.7);
  const n = share < 0.35 ? 3 : 2;
  for (let k = 0; k < n; k++) {
    tone(ctx, out, { t: t + k * 0.32, type: 'square', hz0: 330, hz1: 330, peak: 0.1, attackS: 0.01, decayS: 0.22 });
    tone(ctx, out, { t: t + k * 0.32, type: 'sine', hz0: 55, hz1: 50, peak: 0.35, attackS: 0.01, decayS: 0.25 });
  }
}

/** The battle lost: a long falling chord. */
export function lost(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  for (const hz of [220, 261.6, 311.1]) tone(ctx, out, { t, type: 'sawtooth', hz0: hz, hz1: hz / 2, peak: 0.06, attackS: 0.2, decayS: 3.5 });
}

/** Money in (the HUD's chit reaching the counter): a coin tick, pitched higher with a bigger sum. */
export function coin(ctx: BaseAudioContext, out: AudioNode, amount: number, t = ctx.currentTime): void {
  const up = Math.min(12, Math.max(0, Math.log2(Math.max(1, amount / 25)) * 2.5)), hz = 1500 * 2 ** (up / 12);
  tone(ctx, out, { t, type: 'triangle', hz0: hz, hz1: hz * 0.98, peak: 0.12, attackS: 0.002, decayS: 0.08 });
  tone(ctx, out, { t: t + 0.045, type: 'sine', hz0: hz * 1.5, hz1: hz * 1.5, peak: 0.08, attackS: 0.002, decayS: 0.14 });
}

/** A card ready (its lamp on): a relay's click, two contacts closing. */
export function relay(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  const { white } = noiseOf(ctx);
  for (const [dt, hz] of [[0, 3500], [0.018, 2200]] as const) burstOf(ctx, out, { t: t + dt, buf: white, chain: [filter(ctx, 'bandpass', hz, 4)], peak: 0.35, attackS: 0.0008, decayS: 0.02 });
  tone(ctx, out, { t, type: 'sine', hz0: 240, hz1: 120, peak: 0.08, attackS: 0.002, decayS: 0.05 });
}

/** A purchase: the price tag's snip, then the card's thunk into its rack slot (the HUD's landing at 500 ms). */
export function purchase(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  const { white, brown } = noiseOf(ctx);
  burstOf(ctx, out, { t, buf: white, chain: [filter(ctx, 'highpass', 4000)], peak: 0.14, attackS: 0.001, decayS: 0.03 });
  burstOf(ctx, out, { t: t + 0.03, buf: white, chain: [filter(ctx, 'highpass', 5000)], peak: 0.1, attackS: 0.001, decayS: 0.025 });
  burstOf(ctx, out, { t: t + 0.5, buf: brown, chain: [filter(ctx, 'lowpass', 500)], peak: 0.3, attackS: 0.003, decayS: 0.12 });
  tone(ctx, out, { t: t + 0.5, type: 'sine', hz0: 150, hz1: 70, peak: 0.12, attackS: 0.003, decayS: 0.12 });
}

/** The position hit: a low thud and one alarm blip. */
export function positionHit(ctx: BaseAudioContext, to: AudioNode, t = ctx.currentTime): void {
  const out = trimmed(ctx, to, 0.7);
  tone(ctx, out, { t, type: 'sine', hz0: 70, hz1: 38, peak: 0.6, attackS: 0.004, decayS: 0.3 });
  tone(ctx, out, { t: t + 0.04, type: 'square', hz0: 880, hz1: 880, peak: 0.08, attackS: 0.003, decayS: 0.14 });
}

/** A rubber stamp slammed onto paper (a wave beaten, a result's WON or LOST). */
export function stamp(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  const { white, brown } = noiseOf(ctx);
  burstOf(ctx, out, { t, buf: brown, chain: [filter(ctx, 'lowpass', 900)], peak: 0.6, attackS: 0.002, decayS: 0.09 });
  burstOf(ctx, out, { t, buf: white, chain: [filter(ctx, 'bandpass', 1800, 1.2)], peak: 0.2, attackS: 0.001, decayS: 0.04 });
}

/** A wave beaten: the stamp and a short rising sting (as the HUD's stamp lands, 250 ms after the slip moves). */
export function waveBeaten(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  stamp(ctx, trimmed(ctx, out, 0.5), t + 0.25);
  [0, 4, 7].forEach((s, k) => tone(ctx, out, { t: t + 0.3 + k * 0.08, type: 'triangle', hz0: 523 * 2 ** (s / 12), hz1: 523 * 2 ** (s / 12), peak: 0.07, attackS: 0.005, decayS: 0.3 }));
}

/** The wave's clock, each second of its last ten: a tick, the last three louder. */
export function clockTick(ctx: BaseAudioContext, out: AudioNode, isLoud: boolean, t = ctx.currentTime): void {
  const { white } = noiseOf(ctx);
  burstOf(ctx, out, { t, buf: white, chain: [filter(ctx, 'bandpass', isLoud ? 2600 : 3200, 4)], peak: isLoud ? 0.9 : 0.5, attackS: 0.0008, decayS: 0.03 });
  if (isLoud) tone(ctx, out, { t, type: 'sine', hz0: 1320, hz1: 1320, peak: 0.1, attackS: 0.002, decayS: 0.1 });
}

/** A star stamped on the result (the `k`th, each higher). */
export function starPing(ctx: BaseAudioContext, out: AudioNode, k: number, t = ctx.currentTime): void {
  const hz = 1046.5 * 2 ** ([0, 4, 7][Math.min(2, k)]! / 12);
  tone(ctx, out, { t, type: 'sine', hz0: hz, hz1: hz, peak: 0.12, attackS: 0.002, decayS: 0.6 });
  tone(ctx, out, { t, type: 'sine', hz0: hz * 2.01, hz1: hz * 2.01, peak: 0.03, attackS: 0.002, decayS: 0.3 });
}

/** A star of the mission made certain: a small bright confirm, two rising bell tones. */
export function starMet(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  tone(ctx, out, { t, type: 'sine', hz0: 1318.5, hz1: 1318.5, peak: 0.1, attackS: 0.002, decayS: 0.25 });
  tone(ctx, out, { t: t + 0.09, type: 'sine', hz0: 1975.5, hz1: 1975.5, peak: 0.09, attackS: 0.002, decayS: 0.45 });
}

/** A star of the mission lost: a low refusal, a falling buzz. */
export function starFailed(ctx: BaseAudioContext, out: AudioNode, t = ctx.currentTime): void {
  const lp = filter(ctx, 'lowpass', 900); lp.connect(out); freeAfter(ctx, lp, 2);
  tone(ctx, lp, { t, type: 'sawtooth', hz0: 220, hz1: 140, peak: 0.12, attackS: 0.004, decayS: 0.35 });
  tone(ctx, lp, { t: t + 0.02, type: 'sawtooth', hz0: 224, hz1: 142, peak: 0.08, attackS: 0.004, decayS: 0.35 });
}

/** A chunk of debris whooshing past the camera on screen side `side` (−1 left, 1 right), loudest at `passAt`: rushing
 * air swelling over `riseS` as its pitch climbs, then torn away fast and falling (its Doppler), swept across to its side. */
export function whoosh(ctx: BaseAudioContext, to: AudioNode, side: -1 | 1, passAt: number, riseS = 0.7): void {
  const { white } = noiseOf(ctx), t0 = Math.max(ctx.currentTime, passAt - riseS), end = passAt + 0.45;
  const src = noise(ctx, white), band = filter(ctx, 'bandpass', 500, 1.4), low = filter(ctx, 'lowpass', 6000), g = ctx.createGain(), pan = ctx.createStereoPanner();
  band.frequency.setValueAtTime(500, t0); band.frequency.exponentialRampToValueAtTime(2600, passAt); band.frequency.exponentialRampToValueAtTime(700, end);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.5, passAt - 0.3); g.gain.linearRampToValueAtTime(2.4, passAt); g.gain.exponentialRampToValueAtTime(0.0001, end);
  pan.pan.setValueAtTime(side * 0.2, t0); pan.pan.linearRampToValueAtTime(side * 0.9, passAt + 0.1);
  // Its rush driven into a soft clip, so it is loud for its moment and its peaks stay under -1 dBFS.
  const clip = ctx.createWaveShaper(), curve = new Float32Array(1024);
  for (let k = 0; k < curve.length; k++) curve[k] = 0.8 * Math.tanh(1.6 * ((k / (curve.length - 1)) * 2 - 1));
  clip.curve = curve;
  src.connect(band).connect(low).connect(g).connect(clip).connect(pan).connect(to);
  src.start(t0, Math.random() * 1.5); src.stop(end + 0.05);
  src.onended = () => pan.disconnect();
}

/** Game time `gameAt` on the audio clock, `now` the clock as game time was `gameNow` at `speed`, early by the device's
 * `latencyS` so it is heard then. */
export function soundTimeOf(now: number, gameAt: number, gameNow: number, speed: number, latencyS: number): number {
  return now + (gameAt - gameNow) / Math.max(0.1, speed) - latencyS;
}
