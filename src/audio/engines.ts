/**
 * The sounds that last (a video game's audio): each aircraft's engines on its pass, distinct by type so a player with
 * his eyes on the ground can tell which one is coming (the Hog's fan whistle, the Viper's roar, the Pig's low tearing
 * blast, the Buff's far eight-engine drone, the Herk's four-turboprop drone, the Weasel's smoky howl, the Cobra's blade slap and turbine whine), the
 * enemy columns' engines and tracks as one bed, the anti-aircraft guns' fire, and the paratroopers' canopies gliding. Each is a running Web Audio voice whose
 * level, pan, air cutoff and pitch are set every frame from the camera (src/audio/hearing.ts).
 *
 * @module
 */
import { takesOf } from './clips';
import { makeFilter, makeNoise, noiseOf } from './sfx';

/** A voice's character: its rumble (brown noise, low-passed), its hiss (white noise, band-passed), its tones (Hz), a
 * throb (an amplitude beat, Hz and depth 0 to 1), and the distance at which it is at full level, m. */
interface EngineSound {
  rumbleHz: number; rumble: number; hissHz: number; hissQ: number; hiss: number;
  tones: readonly number[]; tone: number; throbHz: number; throb: number; refM: number;
  /** Its level's trim, so every pass sits on its loudness target (src/audio/levels.ts). */
  trim?: number;
  /** A recorded loop under it (src/audio/clips: its name), at this playback rate and gain; the synthesis then plays at
   * `synth` of its level, as sweetening. */
  clip?: { name: string; rate: number; gain: number; synth: number };
}

/** Each aircraft model's engines (src/balance.json assets' `model`). */
export const ENGINE_SOUNDS: Record<string, EngineSound> = {
  // A-10: two TF34 fans, a high whistle over a soft rumble.
  a10: { clip: { name: 'loop-a10', rate: 1, gain: 1.6, synth: 0.5 }, rumbleHz: 320, rumble: 0.35, hissHz: 3600, hissQ: 2, hiss: 0.55, tones: [1150, 2310], tone: 0.05, throbHz: 0, throb: 0, refM: 300, trim: 0.81 },
  // F-16: one big afterburning turbofan, a broad roar.
  f16: { clip: { name: 'loop-jet', rate: 1, gain: 1.3, synth: 0.25 }, rumbleHz: 550, rumble: 1, hissHz: 1500, hissQ: 0.7, hiss: 0.35, tones: [], tone: 0, throbHz: 0, throb: 0, refM: 400, trim: 0.52 },
  // F-111: low and fast, the loudest, a tearing blast.
  f111: { clip: { name: 'loop-jet', rate: 0.78, gain: 1.4, synth: 0.3 }, rumbleHz: 800, rumble: 1.2, hissHz: 2400, hissQ: 0.6, hiss: 0.6, tones: [], tone: 0, throbHz: 0, throb: 0, refM: 500, trim: 0.57 },
  // B-52: eight engines far up, a deep drone that beats slowly.
  b52: { clip: { name: 'loop-b52', rate: 0.85, gain: 1.6, synth: 0.4 }, rumbleHz: 170, rumble: 1, hissHz: 700, hissQ: 1, hiss: 0.12, tones: [62, 63.3], tone: 0.15, throbHz: 1.3, throb: 0.35, refM: 2600, trim: 0.73 },
  // F-4G: two J79s, the famous smoky howl.
  f4g: { clip: { name: 'loop-jet', rate: 0.9, gain: 0.8, synth: 0.4 }, rumbleHz: 450, rumble: 0.8, hissHz: 1150, hissQ: 4, hiss: 0.6, tones: [], tone: 0, throbHz: 0, throb: 0, refM: 450, trim: 1.9 },
  // AH-1: the two-bladed rotor's slap and the turbine's whine.
  ah1: { clip: { name: 'loop-rotor', rate: 1, gain: 1.6, synth: 0.25 }, rumbleHz: 260, rumble: 0.7, hissHz: 1400, hissQ: 1, hiss: 0.25, tones: [6200], tone: 0.015, throbHz: 10.8, throb: 0.9, refM: 260, trim: 0.91 },
  // C-130H: four T56 turboprops low (about 180 m), a deep drone with the propellers' beat (recorded on a static-line drop).
  c130: { clip: { name: 'loop-c130', rate: 1, gain: 1.5, synth: 0.3 }, rumbleHz: 240, rumble: 0.8, hissHz: 900, hissQ: 1, hiss: 0.1, tones: [68, 136], tone: 0.12, throbHz: 1.1, throb: 0.25, refM: 450, trim: 0.6 },
  // A canopy gliding: its cloth's flutter (recorded), no synthesis.
  canopy: { clip: { name: 'para-flutter', rate: 1, gain: 0.6, synth: 0 }, rumbleHz: 200, rumble: 0, hissHz: 1000, hissQ: 1, hiss: 0, tones: [], tone: 0, throbHz: 0, throb: 0, refM: 120 },
  // The enemy columns: diesels and tracks, a low growl with a clatter.
  column: { rumbleHz: 180, rumble: 1, hissHz: 900, hissQ: 3, hiss: 0.25, tones: [], tone: 0, throbHz: 7, throb: 0.35, refM: 350 },
  // The anti-aircraft guns: a fast buzzing rattle.
  aaGun: { rumbleHz: 900, rumble: 0.6, hissHz: 2200, hissQ: 1, hiss: 0.7, tones: [], tone: 0, throbHz: 17, throb: 1, refM: 400 },
};

/** A running voice: set it each frame, free it when its source is gone. */
export class EngineVoice {
  private readonly rumbleSrc: AudioBufferSourceNode; private readonly hissSrc: AudioBufferSourceNode;
  private readonly rumbleF: BiquadFilterNode; private readonly hissF: BiquadFilterNode; private readonly oscs: OscillatorNode[];
  private readonly air: BiquadFilterNode; private readonly pan: StereoPannerNode; private readonly level: GainNode;
  private readonly lfo: OscillatorNode | null; private readonly loop: AudioBufferSourceNode | null;

  /** A voice of `sound` playing into `out`, silent until set. */
  constructor(private readonly ctx: BaseAudioContext, private readonly sound: EngineSound, out: AudioNode) {
    const { white, brown } = noiseOf(ctx), body = ctx.createGain(), t = ctx.currentTime;
    this.level = ctx.createGain(); this.level.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    this.air = makeFilter(ctx, 'lowpass', 18000);
    this.rumbleSrc = makeNoise(ctx, brown); this.rumbleF = makeFilter(ctx, 'lowpass', sound.rumbleHz);
    this.hissSrc = makeNoise(ctx, white); this.hissF = makeFilter(ctx, 'bandpass', sound.hissHz, sound.hissQ);
    const rg = ctx.createGain(), hg = ctx.createGain(), tg = ctx.createGain();
    rg.gain.value = sound.rumble; hg.gain.value = sound.hiss; tg.gain.value = sound.tone;
    this.rumbleSrc.connect(this.rumbleF).connect(rg).connect(body);
    this.hissSrc.connect(this.hissF).connect(hg).connect(body);
    this.oscs = sound.tones.map(hz => { const o = ctx.createOscillator(); o.frequency.value = hz; o.connect(tg); o.start(t); return o; });
    tg.connect(body);
    this.lfo = null;
    if (sound.throbHz > 0) {
      // The throb: the body's gain beats between 1 - depth and 1.
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.type = sound.throbHz > 5 ? 'square' : 'sine'; lfo.frequency.value = sound.throbHz;
      depth.gain.value = sound.throb / 2; body.gain.value = 1 - sound.throb / 2;
      lfo.connect(depth).connect(body.gain); lfo.start(t);
      this.lfo = lfo;
    }
    // The recording under the synthesis, when it is decoded: looped, its pitch following the Doppler.
    const mix = ctx.createGain(), loop = sound.clip ? takesOf(ctx, sound.clip.name)[0] : undefined;
    this.loop = null;
    if (loop && sound.clip) {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = loop; src.loop = true; src.playbackRate.value = sound.clip.rate; g.gain.value = sound.clip.gain;
      src.connect(g).connect(this.air); src.start(t, Math.random() * loop.duration);
      mix.gain.value = sound.clip.synth;
      this.loop = src;
    }
    body.connect(mix).connect(this.air).connect(this.pan).connect(this.level).connect(out);
    this.rumbleSrc.start(t, Math.random() * 1.5); this.hissSrc.start(t, Math.random() * 1.5);
  }

  /** Sets its level, pan, the air's cutoff and its pitch (Doppler), gliding there over `glideS`. */
  set(gain: number, pan: number, lowHz: number, pitch: number, glideS = 0.08): void {
    const t = this.ctx.currentTime, s = this.sound;
    this.level.gain.setTargetAtTime(gain * (s.trim ?? 1), t, glideS);
    this.pan.pan.setTargetAtTime(pan, t, glideS);
    this.air.frequency.setTargetAtTime(lowHz, t, glideS);
    this.rumbleSrc.playbackRate.setTargetAtTime(pitch, t, glideS);
    this.hissSrc.playbackRate.setTargetAtTime(pitch, t, glideS);
    if (this.loop && s.clip) this.loop.playbackRate.setTargetAtTime(s.clip.rate * pitch, t, glideS);
    this.rumbleF.frequency.setTargetAtTime(s.rumbleHz * pitch, t, glideS);
    this.hissF.frequency.setTargetAtTime(s.hissHz * pitch, t, glideS);
    this.oscs.forEach((o, k) => o.frequency.setTargetAtTime(s.tones[k]! * pitch, t, glideS));
  }

  /** Fades it out and frees it. */
  stop(): void {
    const t = this.ctx.currentTime;
    this.level.gain.setTargetAtTime(0, t, 0.1);
    const end = t + 0.6;
    this.rumbleSrc.stop(end); this.hissSrc.stop(end);
    for (const o of this.oscs) o.stop(end);
    this.lfo?.stop(end); this.loop?.stop(end);
    this.rumbleSrc.onended = () => this.level.disconnect();
  }
}
