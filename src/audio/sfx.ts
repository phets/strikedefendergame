/**
 * The one-shot effects, synthesised with Web Audio (a video game's audio; nothing downloaded): impacts by size, a
 * battery firing far off, an anti-aircraft missile's launch, a vehicle knocked out, our TOW and tank gun, and the
 * panels' sounds (money, a purchase, an asset ready, cannot afford, pause in and out, a wave coming, the alarm of the
 * position hit, the battle lost). Each plays into the node it is given (a panned, distance-set chain for the world's
 * sounds, the effects bus for the panels') and frees itself when it ends.
 *
 * @module
 */
import { peakOf, playClip, takesOf } from './clips';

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
export function makeNoise(ctx: BaseAudioContext, buf: AudioBuffer, rate = 1): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
  return s;
}

/** A filter of `type` at `hz` (quality `q`). */
export function makeFilter(ctx: BaseAudioContext, type: BiquadFilterType, hz: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = hz; f.Q.value = q;
  return f;
}

/** An envelope: a gain rising to `peak` in `attackS`, then falling to silence over `decayS` (exponentially). */
function makeEnvelope(ctx: BaseAudioContext, atS: number, peak: number, attackS: number, decayS: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, atS);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), atS + attackS);
  g.gain.exponentialRampToValueAtTime(0.0001, atS + attackS + decayS);
  return g;
}

/** Noise through `chain` into `out`, enveloped, started at `atS`, freed after `lenS`. */
function playBurst(ctx: BaseAudioContext, out: AudioNode, o: { atS: number; buf: AudioBuffer; rate?: number; chain: AudioNode[]; peak: number; attackS: number; decayS: number }): void {
  const src = makeNoise(ctx, o.buf, o.rate ?? 1), e = makeEnvelope(ctx, o.atS, o.peak, o.attackS, o.decayS);
  let at: AudioNode = src;
  for (const n of o.chain) { at.connect(n); at = n; }
  at.connect(e).connect(out);
  src.start(o.atS, Math.random() * 1.5);
  src.stop(o.atS + o.attackS + o.decayS + 0.05);
  src.onended = () => e.disconnect();
}

/** A tone of `type` gliding from `hz0` to `hz1`, enveloped, into `out`. */
function playTone(ctx: BaseAudioContext, out: AudioNode, o: { atS: number; type: OscillatorType; hz0: number; hz1: number; peak: number; attackS: number; decayS: number }): void {
  const osc = ctx.createOscillator(), e = makeEnvelope(ctx, o.atS, o.peak, o.attackS, o.decayS), end = o.atS + o.attackS + o.decayS;
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.hz0, o.atS);
  osc.frequency.exponentialRampToValueAtTime(o.hz1, end);
  osc.connect(e).connect(out);
  osc.start(o.atS);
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
function makeTrim(ctx: BaseAudioContext, out: AudioNode, level: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = level; g.connect(out);
  freeAfter(ctx, g, 10);
  return g;
}

/** A bomb or shell landing, `radius` its area, m: a crack, a body and a long rolling tail, bigger and lower with size. */
export function playImpact(ctx: BaseAudioContext, to: AudioNode, radius: number, atS = ctx.currentTime): void {
  const out = makeTrim(ctx, to, 0.5);
  const { white, brown } = noiseOf(ctx), size = Math.max(0.3, Math.min(3, radius / 30));
  playBurst(ctx, out, { atS, buf: white, chain: [makeFilter(ctx, 'bandpass', 2500 / Math.sqrt(size), 0.6)], peak: 0.5, attackS: 0.003, decayS: 0.12 });
  playBurst(ctx, out, { atS, buf: brown, rate: 1 / Math.sqrt(size), chain: [makeFilter(ctx, 'lowpass', 900 / size)], peak: 1.1, attackS: 0.01, decayS: 0.6 * size + 0.4 });
  playBurst(ctx, out, { atS: atS + 0.05, buf: brown, rate: 0.5, chain: [makeFilter(ctx, 'lowpass', 220)], peak: 0.6 * Math.min(1.5, size), attackS: 0.15, decayS: 1.8 * size + 0.8 });
  playTone(ctx, out, { atS, type: 'sine', hz0: 90 / Math.sqrt(size), hz1: 30, peak: 0.7, attackS: 0.005, decayS: 0.35 * size + 0.2 });
}

/** A battery's guns firing beyond the map: a deep far thud, `heavy` the bigger guns (three of them, a little apart). */
export function playBattery(ctx: BaseAudioContext, out: AudioNode, heavy: boolean, atS = ctx.currentTime): void {
  const { brown } = noiseOf(ctx);
  for (let k = 0; k < 3; k++) {
    const at = atS + k * (0.25 + 0.15 * k);
    playBurst(ctx, out, { atS: at, buf: brown, rate: heavy ? 0.45 : 0.7, chain: [makeFilter(ctx, 'lowpass', heavy ? 160 : 260)], peak: heavy ? 0.7 : 0.5, attackS: 0.02, decayS: heavy ? 1.6 : 1 });
    playTone(ctx, out, { atS: at, type: 'sine', hz0: heavy ? 55 : 75, hz1: 28, peak: 0.4, attackS: 0.01, decayS: 0.5 });
  }
}

/** An anti-aircraft missile's launch: a hard crack and a tearing rocket motor fading up and away. */
export function playAaMissile(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  const { white } = noiseOf(ctx), bp = makeFilter(ctx, 'bandpass', 1200, 0.8);
  bp.frequency.setValueAtTime(700, atS);
  bp.frequency.exponentialRampToValueAtTime(2600, atS + 2.5);
  playBurst(ctx, out, { atS, buf: white, chain: [makeFilter(ctx, 'highpass', 600)], peak: 0.4, attackS: 0.002, decayS: 0.1 });
  playBurst(ctx, out, { atS, buf: white, chain: [bp], peak: 0.45, attackS: 0.06, decayS: 2.6 });
}

/** An aircraft hit and going down: a hard crack and its engine's falling, failing whine. */
export function playShotDown(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  playImpact(ctx, out, 12, atS);
  playTone(ctx, out, { atS: atS + 0.1, type: 'sawtooth', hz0: 1400, hz1: 180, peak: 0.12, attackS: 0.05, decayS: 3.6 });
  const { white } = noiseOf(ctx), bp = makeFilter(ctx, 'bandpass', 2000, 1.5);
  bp.frequency.setValueAtTime(2400, atS); bp.frequency.exponentialRampToValueAtTime(400, atS + 3.8);
  playBurst(ctx, out, { atS: atS + 0.1, buf: white, chain: [bp], peak: 0.3, attackS: 0.2, decayS: 3.5 });
}

/** A vehicle knocked out: its ammunition going, a heavy blast with crackling after. */
export function playKnockedOut(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  playImpact(ctx, out, 20, atS);
  const { white } = noiseOf(ctx);
  for (let k = 0; k < 7; k++) playBurst(ctx, out, { atS: atS + 0.4 + k * 0.17 + 0.1 * Math.sin(k * 7), buf: white, chain: [makeFilter(ctx, 'bandpass', 1500 + 400 * (k % 3), 1.5)], peak: 0.15, attackS: 0.002, decayS: 0.06 });
}

/** One of ours firing: the tank's gun (a hard, short blast) or the Bradley's TOW (a pop and a hiss going away). */
export function playOurShot(ctx: BaseAudioContext, to: AudioNode, weapon: 'tow' | 'gun', atS = ctx.currentTime): void {
  const { white, brown } = noiseOf(ctx);
  if (weapon === 'gun') {
    const out = makeTrim(ctx, to, 0.6);
    playBurst(ctx, out, { atS, buf: white, chain: [makeFilter(ctx, 'lowpass', 3000)], peak: 0.9, attackS: 0.002, decayS: 0.18 });
    playBurst(ctx, out, { atS, buf: brown, chain: [makeFilter(ctx, 'lowpass', 400)], peak: 0.9, attackS: 0.005, decayS: 0.7 });
    return;
  }
  const out = to;
  playBurst(ctx, out, { atS, buf: brown, chain: [makeFilter(ctx, 'lowpass', 700)], peak: 0.6, attackS: 0.004, decayS: 0.15 });
  playBurst(ctx, out, { atS: atS + 0.05, buf: white, chain: [makeFilter(ctx, 'bandpass', 3000, 1)], peak: 0.3, attackS: 0.05, decayS: 1.4 });
}

/** The money coming in: a small bright tick (two for a bigger sum). */
export function playEarned(ctx: BaseAudioContext, out: AudioNode, amount: number, atS = ctx.currentTime): void {
  const n = amount >= 500 ? 3 : amount >= 100 ? 2 : 1;
  for (let k = 0; k < n; k++) playTone(ctx, out, { atS: atS + k * 0.07, type: 'triangle', hz0: 1760 + 220 * k, hz1: 1700 + 220 * k, peak: 0.12, attackS: 0.002, decayS: 0.09 });
}

/** A purchase: the register's two notes, down. */
export function playBought(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  playTone(ctx, out, { atS, type: 'square', hz0: 660, hz1: 660, peak: 0.07, attackS: 0.003, decayS: 0.08 });
  playTone(ctx, out, { atS: atS + 0.09, type: 'square', hz0: 440, hz1: 440, peak: 0.07, attackS: 0.003, decayS: 0.16 });
}

/** An asset ready again: a clean rising pair, like a panel's lamp coming on. */
export function playReady(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  playTone(ctx, out, { atS, type: 'sine', hz0: 880, hz1: 880, peak: 0.13, attackS: 0.004, decayS: 0.12 });
  playTone(ctx, out, { atS: atS + 0.1, type: 'sine', hz0: 1320, hz1: 1320, peak: 0.13, attackS: 0.004, decayS: 0.25 });
}

/** Cannot afford it, or cannot do it: a short low buzz. */
export function playDenied(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  playTone(ctx, out, { atS, type: 'sawtooth', hz0: 140, hz1: 120, peak: 0.08, attackS: 0.005, decayS: 0.18 });
}

/** The pause in (a switch thrown, a falling sigh) or out (the same, rising). */
export function playPause(ctx: BaseAudioContext, out: AudioNode, isPaused: boolean, atS = ctx.currentTime): void {
  const { white } = noiseOf(ctx);
  playBurst(ctx, out, { atS, buf: white, chain: [makeFilter(ctx, 'bandpass', 4000, 2)], peak: 0.15, attackS: 0.001, decayS: 0.03 });
  playTone(ctx, out, { atS, type: 'sine', hz0: isPaused ? 600 : 300, hz1: isPaused ? 300 : 600, peak: 0.1, attackS: 0.01, decayS: 0.22 });
}

/** A wave coming: a distant air-raid-like siren swell, low. */
export function playWave(ctx: BaseAudioContext, to: AudioNode, atS = ctx.currentTime): void {
  const out = makeTrim(ctx, to, 0.5);
  playTone(ctx, out, { atS, type: 'triangle', hz0: 220, hz1: 440, peak: 0.12, attackS: 1.2, decayS: 1.6 });
  playTone(ctx, out, { atS, type: 'triangle', hz0: 222, hz1: 445, peak: 0.08, attackS: 1.2, decayS: 1.6 });
}

/** The position hit: a klaxon that is felt (two hard low pulses), more urgent as its hold runs out. */
export function playAlarm(ctx: BaseAudioContext, to: AudioNode, share: number, atS = ctx.currentTime): void {
  const out = makeTrim(ctx, to, 0.7);
  const n = share < 0.35 ? 3 : 2;
  for (let k = 0; k < n; k++) {
    playTone(ctx, out, { atS: atS + k * 0.32, type: 'square', hz0: 330, hz1: 330, peak: 0.1, attackS: 0.01, decayS: 0.22 });
    playTone(ctx, out, { atS: atS + k * 0.32, type: 'sine', hz0: 55, hz1: 50, peak: 0.35, attackS: 0.01, decayS: 0.25 });
  }
}

/** The battle lost: a long falling chord. */
export function playLost(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  for (const hz of [220, 261.6, 311.1]) playTone(ctx, out, { atS, type: 'sawtooth', hz0: hz, hz1: hz / 2, peak: 0.06, attackS: 0.2, decayS: 3.5 });
}

/** Money in (the HUD's chit reaching the counter): a coin tick, pitched higher with a bigger sum. */
export function playCoin(ctx: BaseAudioContext, out: AudioNode, amount: number, atS = ctx.currentTime): void {
  const up = Math.min(12, Math.max(0, Math.log2(Math.max(1, amount / 25)) * 2.5)), hz = 1500 * 2 ** (up / 12);
  playTone(ctx, out, { atS, type: 'triangle', hz0: hz, hz1: hz * 0.98, peak: 0.12, attackS: 0.002, decayS: 0.08 });
  playTone(ctx, out, { atS: atS + 0.045, type: 'sine', hz0: hz * 1.5, hz1: hz * 1.5, peak: 0.08, attackS: 0.002, decayS: 0.14 });
}

/** A card ready (its lamp on): a relay's click, two contacts closing. */
export function playRelay(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  const { white } = noiseOf(ctx);
  for (const [dt, hz] of [[0, 3500], [0.018, 2200]] as const) playBurst(ctx, out, { atS: atS + dt, buf: white, chain: [makeFilter(ctx, 'bandpass', hz, 4)], peak: 0.35, attackS: 0.0008, decayS: 0.02 });
  playTone(ctx, out, { atS, type: 'sine', hz0: 240, hz1: 120, peak: 0.08, attackS: 0.002, decayS: 0.05 });
}

/** A purchase: the price tag's snip, then the card's thunk into its rack slot (the HUD's landing at 500 ms). */
export function playPurchase(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  const { white, brown } = noiseOf(ctx);
  playBurst(ctx, out, { atS, buf: white, chain: [makeFilter(ctx, 'highpass', 4000)], peak: 0.14, attackS: 0.001, decayS: 0.03 });
  playBurst(ctx, out, { atS: atS + 0.03, buf: white, chain: [makeFilter(ctx, 'highpass', 5000)], peak: 0.1, attackS: 0.001, decayS: 0.025 });
  playBurst(ctx, out, { atS: atS + 0.5, buf: brown, chain: [makeFilter(ctx, 'lowpass', 500)], peak: 0.3, attackS: 0.003, decayS: 0.12 });
  playTone(ctx, out, { atS: atS + 0.5, type: 'sine', hz0: 150, hz1: 70, peak: 0.12, attackS: 0.003, decayS: 0.12 });
}

/** The position hit: a low thud and one alarm blip. */
export function playPositionHit(ctx: BaseAudioContext, to: AudioNode, atS = ctx.currentTime): void {
  const out = makeTrim(ctx, to, 0.7);
  playTone(ctx, out, { atS, type: 'sine', hz0: 70, hz1: 38, peak: 0.6, attackS: 0.004, decayS: 0.3 });
  playTone(ctx, out, { atS: atS + 0.04, type: 'square', hz0: 880, hz1: 880, peak: 0.08, attackS: 0.003, decayS: 0.14 });
}

/** A rubber stamp slammed onto paper (a wave beaten, a result's WON or LOST). */
export function playStamp(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  const { white, brown } = noiseOf(ctx);
  playBurst(ctx, out, { atS, buf: brown, chain: [makeFilter(ctx, 'lowpass', 900)], peak: 0.6, attackS: 0.002, decayS: 0.09 });
  playBurst(ctx, out, { atS, buf: white, chain: [makeFilter(ctx, 'bandpass', 1800, 1.2)], peak: 0.2, attackS: 0.001, decayS: 0.04 });
}

/** A wave beaten: the stamp and a short rising sting (as the HUD's stamp lands, 250 ms after the slip moves). */
export function playWaveBeaten(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  playStamp(ctx, makeTrim(ctx, out, 0.5), atS + 0.25);
  [0, 4, 7].forEach((s, k) => playTone(ctx, out, { atS: atS + 0.3 + k * 0.08, type: 'triangle', hz0: 523 * 2 ** (s / 12), hz1: 523 * 2 ** (s / 12), peak: 0.07, attackS: 0.005, decayS: 0.3 }));
}

/** The wave's clock, each second of its last ten: a tick, the last three louder. */
export function playClockTick(ctx: BaseAudioContext, out: AudioNode, isLoud: boolean, atS = ctx.currentTime): void {
  const { white } = noiseOf(ctx);
  playBurst(ctx, out, { atS, buf: white, chain: [makeFilter(ctx, 'bandpass', isLoud ? 2600 : 3200, 4)], peak: isLoud ? 0.9 : 0.5, attackS: 0.0008, decayS: 0.03 });
  if (isLoud) playTone(ctx, out, { atS, type: 'sine', hz0: 1320, hz1: 1320, peak: 0.1, attackS: 0.002, decayS: 0.1 });
}

/** A star stamped on the result (the `k`th, each higher). */
export function playStarPing(ctx: BaseAudioContext, out: AudioNode, k: number, atS = ctx.currentTime): void {
  const hz = 1046.5 * 2 ** ([0, 4, 7][Math.min(2, k)]! / 12);
  playTone(ctx, out, { atS, type: 'sine', hz0: hz, hz1: hz, peak: 0.12, attackS: 0.002, decayS: 0.6 });
  playTone(ctx, out, { atS, type: 'sine', hz0: hz * 2.01, hz1: hz * 2.01, peak: 0.03, attackS: 0.002, decayS: 0.3 });
}

/** A star of the mission made certain: a small bright confirm, two rising bell tones. */
export function playStarMet(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  playTone(ctx, out, { atS, type: 'sine', hz0: 1318.5, hz1: 1318.5, peak: 0.1, attackS: 0.002, decayS: 0.25 });
  playTone(ctx, out, { atS: atS + 0.09, type: 'sine', hz0: 1975.5, hz1: 1975.5, peak: 0.09, attackS: 0.002, decayS: 0.45 });
}

/** A star of the mission lost: a low refusal, a falling buzz. */
export function playStarFailed(ctx: BaseAudioContext, out: AudioNode, atS = ctx.currentTime): void {
  const lp = makeFilter(ctx, 'lowpass', 900); lp.connect(out); freeAfter(ctx, lp, 2);
  playTone(ctx, lp, { atS, type: 'sawtooth', hz0: 220, hz1: 140, peak: 0.12, attackS: 0.004, decayS: 0.35 });
  playTone(ctx, lp, { atS: atS + 0.02, type: 'sawtooth', hz0: 224, hz1: 142, peak: 0.08, attackS: 0.004, decayS: 0.35 });
}

/** How fast the recorded pass plays: a car's rush sped up to a chunk of debris's. */
const WHOOSH_RATE = 1.35;

/** A chunk of debris whooshing past the camera on screen side `side` (-1 left, 1 right), loudest at `passAtS`: a real
 * close pass recorded (src/audio/clips/whoosh-a, a car over a bridge, sped up), started so its loudest moment lands at
 * `passAtS`, swept across to its side. Silent while the clips are not yet decoded (no synthesis stands in). */
export function playWhoosh(ctx: BaseAudioContext, to: AudioNode, side: -1 | 1, passAtS: number): void {
  const take = takesOf(ctx, 'whoosh-')[0];
  if (!take) return;
  const startS = passAtS - peakOf(take) / WHOOSH_RATE, pan = ctx.createStereoPanner();
  pan.pan.setValueAtTime(side * 0.2, Math.max(ctx.currentTime, startS)); pan.pan.linearRampToValueAtTime(side * 0.9, passAtS + 0.15);
  pan.connect(to);
  freeAfter(ctx, pan, Math.max(0, passAtS - ctx.currentTime) + take.duration);
  playClip(ctx, pan, 'whoosh-', { t: startS, rate: WHOOSH_RATE, gain: 0.8 });
}

/** Game time `gameAtS` on the audio clock, `nowS` the clock as game time was `gameNowS` at `speed`, early by the device's
 * `latencyS` so it is heard then. */
export function soundTimeOf(nowS: number, gameAtS: number, gameNowS: number, speed: number, latencyS: number): number {
  return nowS + (gameAtS - gameNowS) / Math.max(0.1, speed) - latencyS;
}
