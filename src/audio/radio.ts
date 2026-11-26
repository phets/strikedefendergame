/**
 * The radio voices (a video game's audio): babble spoken by a small formant synthesiser (a buzzing glottis through
 * three gliding vowel formants, consonants as bursts of shaped noise), each speaker with his own pitch, throat size and
 * pace, and the same call always babbled the same way so it comes to sound like words. Then the period's radio: a
 * narrow band, a little clipping, a hiss under the voice, a mic click on and a squelch tail off. Nothing is downloaded;
 * nothing said is a word the player needs.
 *
 * @module
 */
import { filter, noise, noiseOf } from './sfx';
import type { CallKind, RadioCall, Speaker } from './radioCalls';

/** Vowel formants F1-F3, Hz (a man's). */
const VOWELS: readonly (readonly [number, number, number])[] = [[730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240], [640, 1190, 2390], [490, 1350, 1690]];

/** Each call's shape: its syllables, the stressed one, and its pace (syllables a second) and pitch lift. */
const SHAPES: Record<CallKind, { syl: number; stress: number; pace: number; lift: number }> = {
  onStation: { syl: 8, stress: 2, pace: 6, lift: 1 },
  checkIn: { syl: 7, stress: 1, pace: 6.5, lift: 1 }, ack: { syl: 4, stress: 2, pace: 6, lift: 1 },
  offTarget: { syl: 5, stress: 3, pace: 6.5, lift: 1.02 }, takingFire: { syl: 4, stress: 0, pace: 8, lift: 1.25 },
  lost: { syl: 5, stress: 1, pace: 7.5, lift: 1.2 }, shot: { syl: 2, stress: 0, pace: 5, lift: 1 },
  splash: { syl: 3, stress: 0, pace: 5, lift: 1 }, wave: { syl: 7, stress: 4, pace: 6, lift: 1.08 },
};

/** A speaker's voice: pitch, Hz; throat (formant scale); pace (a factor). */
interface Voice { f0: number; throat: number; pace: number }

/** The voices: each aircraft type's pilot, the batteries, the forward controller. */
const VOICES: Record<string, Voice> = {
  a10: { f0: 108, throat: 1, pace: 0.95 }, f16: { f0: 122, throat: 1.04, pace: 1.1 }, f111: { f0: 98, throat: 0.96, pace: 1.05 },
  b52: { f0: 92, throat: 0.94, pace: 0.85 }, f4g: { f0: 115, throat: 1.02, pace: 1 }, ah1: { f0: 130, throat: 1.06, pace: 1.05 },
  battery: { f0: 100, throat: 0.97, pace: 0.9 }, fac: { f0: 112, throat: 1, pace: 1 },
};

/** The voice of `s`. */
const voiceOf = (s: Speaker): Voice => VOICES[s.kind === 'pilot' ? s.model : s.kind] ?? VOICES.fac!;

/** A small seeded generator (the same call babbles the same each time). */
function rngOf(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}

/** How long call `c` is on the air, s (its speech, the click and the squelch tail). */
export function callLength(c: RadioCall): number {
  const sh = SHAPES[c.kind], v = voiceOf(c.speaker);
  return 0.12 + sh.syl / (sh.pace * v.pace) + 0.25;
}

/** The radio's chain into `out` from `t` for `lenS`: band, clipping, hiss, click on, squelch off. Returns its input. */
function radioChain(ctx: BaseAudioContext, out: AudioNode, t: number, lenS: number): AudioNode {
  const input = ctx.createGain(), hp = filter(ctx, 'highpass', 450, 0.9), lp = filter(ctx, 'lowpass', 2700, 0.9), drive = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 511.5 - 1) * 3; curve[i] = Math.tanh(x) / Math.tanh(3); }
  drive.curve = curve;
  const level = ctx.createGain(); level.gain.value = 0.3;
  input.connect(hp).connect(drive).connect(lp).connect(level).connect(out);
  const { white } = noiseOf(ctx), hiss = noise(ctx, white), hissG = ctx.createGain(), hissF = filter(ctx, 'bandpass', 1800, 0.5);
  hissG.gain.setValueAtTime(0, t);
  hissG.gain.linearRampToValueAtTime(0.05, t + 0.02);
  hissG.gain.setValueAtTime(0.05, t + lenS - 0.25);
  // The squelch tail: the hiss swells as the carrier drops, then cuts.
  hissG.gain.linearRampToValueAtTime(0.22, t + lenS - 0.2);
  hissG.gain.setValueAtTime(0.22, t + lenS - 0.05);
  hissG.gain.linearRampToValueAtTime(0, t + lenS);
  hiss.connect(hissF).connect(hissG).connect(level);
  hiss.start(t, Math.random()); hiss.stop(t + lenS + 0.05);
  // The mic's click on.
  const click = ctx.createOscillator(), cg = ctx.createGain();
  click.type = 'square'; click.frequency.value = 1200;
  cg.gain.setValueAtTime(0.3, t); cg.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
  click.connect(cg).connect(level); click.start(t); click.stop(t + 0.03);
  hiss.onended = () => level.disconnect();
  return input;
}

/** Speaks call `c` into `out` at `t` (the audio's clock); returns its length, s. */
export function speak(ctx: BaseAudioContext, out: AudioNode, c: RadioCall, t = ctx.currentTime): number {
  const len = callLength(c), sh = SHAPES[c.kind], v = voiceOf(c.speaker), rnd = rngOf(`${c.kind} ${JSON.stringify(c.speaker)}`);
  const input = radioChain(ctx, out, t, len), syl = 1 / (sh.pace * v.pace), t0 = t + 0.1, end = t0 + sh.syl * syl;
  // The glottis: a sawtooth with a little wobble, through three formant band-passes summed.
  const glot = ctx.createOscillator(), wob = ctx.createOscillator(), wobG = ctx.createGain(), voiced = ctx.createGain();
  glot.type = 'sawtooth'; wob.frequency.value = 5.5; wobG.gain.value = v.f0 * 0.02;
  wob.connect(wobG).connect(glot.frequency);
  const forms = [0, 1, 2].map(k => { const f = filter(ctx, 'bandpass', 500, 6 + k * 3), g = ctx.createGain(); g.gain.value = [1, 0.6, 0.25][k]!; glot.connect(f).connect(g).connect(voiced); return f; });
  voiced.connect(input);
  const fric = noise(ctx, noiseOf(ctx).white), fricF = filter(ctx, 'bandpass', 4000, 1.5), fricG = ctx.createGain();
  fric.connect(fricF).connect(fricG).connect(input);
  voiced.gain.setValueAtTime(0, t0); fricG.gain.setValueAtTime(0, t0);
  for (let k = 0; k < sh.syl; k++) {
    const at = t0 + k * syl, vow = VOWELS[Math.floor(rnd() * VOWELS.length)]!, stress = k === sh.stress ? 1.12 : 1;
    // The melody falls over the call, lifted on its stress (and by the call's urgency).
    const f0 = v.f0 * sh.lift * stress * (1.08 - 0.16 * (k / Math.max(1, sh.syl - 1)));
    glot.frequency.setTargetAtTime(f0, at, 0.03);
    forms.forEach((f, i) => f.frequency.setTargetAtTime(vow[i]! * v.throat, at + 0.02, 0.025));
    // A consonant at most syllables' onset: a noise burst (its place by its band), the voice dipping under it.
    const hasCons = rnd() < 0.75, consS = hasCons ? syl * 0.28 : 0.02;
    if (hasCons) { fricF.frequency.setValueAtTime(1500 + rnd() * 4500, at); fricG.gain.setTargetAtTime(0.25 + rnd() * 0.3, at, 0.008); fricG.gain.setTargetAtTime(0, at + consS * 0.7, 0.01); }
    voiced.gain.setTargetAtTime(0.05, at, 0.01);
    voiced.gain.setTargetAtTime(0.9 * stress, at + consS, 0.015);
    voiced.gain.setTargetAtTime(0.3, at + syl * 0.85, 0.02);
  }
  voiced.gain.setTargetAtTime(0, end, 0.03);
  for (const s of [glot, wob, fric]) { s.start(t0); s.stop(end + 0.2); }
  return len;
}
