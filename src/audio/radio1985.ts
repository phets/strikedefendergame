/**
 * The 1985 radio (a video game's audio), behind `?radio=1985`: the voices as heard over a VHF tactical set. Each call
 * is keyed: a key click, a faint hiss under the voice while the key is held, and the squelch's tail of hiss when it is
 * let go. Everything goes through a narrow band (two-pole filters twice, 300 Hz to 3 kHz), a saturation, and the band
 * again. Built live from Web Audio nodes: the clips are untouched, the noise is made in code (src/audio/sfx.ts
 * noiseOf), nothing is downloaded. One call at a time, as the set today: a new call cuts the one keyed, and the
 * queue (src/audio/radioQueue.ts) hears a call ended only once its tail has died.
 *
 * @module
 */
import { makeFilter, makeNoise, noiseOf } from './sfx';

/** The 1985 set's sound: its band, its drive, its levels and its timings (s). */
export const RADIO_1985 = {
  /** The band's low and high edges, Hz. */
  lowHz: 300, highHz: 3000,
  /** The gain into the saturation, and its curve's hardness. */
  drive: 2.2, hardness: 2.8,
  /** The hiss under the voice while keyed, and the squelch tail's level. */
  bedLevel: 0.01, tailLevel: 0.1,
  /** The key click's level. */
  clickLevel: 0.5,
  /** From the press to the key down, from the key down to the voice, and the squelch tail after the voice. */
  leadS: 0.06, keyToVoiceS: 0.09, tailS: 0.2,
} as const;

/** The key click, made once per context: a sharp step decaying in 2 ms, roughened with noise (12 ms). */
const clicks = new WeakMap<BaseAudioContext, AudioBuffer>();

/** The key click's buffer in `ctx`. */
function clickOf(ctx: BaseAudioContext): AudioBuffer {
  let b = clicks.get(ctx);
  if (b) return b;
  const n = Math.round(ctx.sampleRate * 0.012), data = new Float32Array(n);
  let seed = 4242;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const decay = Math.exp(-i / (ctx.sampleRate * 0.002)), rough = seed / 2147483648 - 1;
    data[i] = decay * (i < ctx.sampleRate * 0.0006 ? 1 : 0.35 * rough - 0.4);
  }
  b = ctx.createBuffer(1, n, ctx.sampleRate);
  b.getChannelData(0).set(data);
  clicks.set(ctx, b);
  return b;
}

/** A call keyed: its sources (stopped on a cut) and its gain (faded on a cut). */
interface Keyed { sources: AudioBufferSourceNode[]; key: GainNode }

/** The 1985 set: a line played through it into `out`. */
export class Radio1985Set {
  private readonly input: GainNode;
  private playing: Keyed | null = null;

  /** The set, its sound into `out`. */
  constructor(private readonly ctx: BaseAudioContext, out: AudioNode) {
    const r = RADIO_1985, n = 1024, curve = new Float32Array(n);
    for (let k = 0; k < n; k++) { const x = (k / (n - 1)) * 2 - 1; curve[k] = Math.tanh(r.hardness * x) / Math.tanh(r.hardness); }
    this.input = ctx.createGain();
    const drive = ctx.createGain(), shaper = ctx.createWaveShaper(), trim = ctx.createGain();
    shaper.curve = curve; drive.gain.value = r.drive; trim.gain.value = 0.75;
    // The band twice before the saturation (steep, as a set's audio stages), and once after it (its new harmonics).
    this.input
      .connect(makeFilter(ctx, 'highpass', r.lowHz)).connect(makeFilter(ctx, 'highpass', r.lowHz))
      .connect(makeFilter(ctx, 'lowpass', r.highHz)).connect(makeFilter(ctx, 'lowpass', r.highHz))
      .connect(drive).connect(shaper)
      .connect(makeFilter(ctx, 'highpass', r.lowHz)).connect(makeFilter(ctx, 'lowpass', r.highHz))
      .connect(trim).connect(out);
  }

  /** Whether a call is still heard (its tail too). */
  get isSpeaking(): boolean { return this.playing !== null; }

  /** Keys the set and says `buf`, cutting any call; `onEnd` once its squelch tail has died. Its length, s. */
  say(buf: AudioBuffer, onEnd: () => void): number {
    this.cut();
    const ctx = this.ctx, r = RADIO_1985, keyAtS = ctx.currentTime + r.leadS, voiceAtS = keyAtS + r.keyToVoiceS;
    const releaseS = voiceAtS + buf.duration, endS = releaseS + r.tailS, key = ctx.createGain();
    key.connect(this.input);
    // The key click.
    const click = ctx.createBufferSource(), cg = ctx.createGain();
    click.buffer = clickOf(ctx); cg.gain.value = r.clickLevel;
    click.connect(cg).connect(key); click.start(keyAtS);
    // The voice.
    const voice = ctx.createBufferSource();
    voice.buffer = buf; voice.connect(key); voice.start(voiceAtS);
    // The hiss while keyed, then the squelch's tail: louder at once, dying out by the end.
    const hiss = makeNoise(ctx, noiseOf(ctx).white), hg = ctx.createGain();
    hg.gain.setValueAtTime(0, ctx.currentTime);
    hg.gain.setValueAtTime(r.bedLevel, keyAtS);
    hg.gain.setValueAtTime(r.bedLevel, releaseS);
    hg.gain.linearRampToValueAtTime(r.tailLevel, releaseS + 0.006);
    hg.gain.setValueAtTime(r.tailLevel, releaseS + r.tailS * 0.55);
    hg.gain.linearRampToValueAtTime(0, endS);
    hiss.connect(hg).connect(key);
    hiss.start(keyAtS); hiss.stop(endS + 0.01);
    const me: Keyed = { sources: [click, voice, hiss], key };
    this.playing = me;
    hiss.onended = () => { key.disconnect(); if (this.playing === me) { this.playing = null; onEnd(); } };
    return endS + 0.01 - ctx.currentTime;
  }

  /** Cuts the call keyed (a priority 1 call coming in): faded in 10 ms, every source stopped. */
  cut(): void {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    const t = this.ctx.currentTime;
    p.key.gain.setTargetAtTime(0, t, 0.01);
    for (const s of p.sources) s.stop(t + 0.05);
  }
}
