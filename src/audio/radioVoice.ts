/**
 * The radio's voices (a video game's audio): the recorded lines (src/audio/voices, the Writer's
 * manifest), picked for each radio event (src/game/radioEvents.ts) and played through a radio's sound: band-limited,
 * a little saturated, a squelch click at each end and a hiss while keyed. The world's blasts duck under a line. An
 * event with no recorded clip says nothing. `?radio=1985` swaps the set for a 1985 VHF tactical set's sound
 * (src/audio/radio1985.ts).
 *
 * @module
 */
import manifest from './voices/manifest.json';
import { makeFilter, makeNoise, noiseOf } from './sfx';
import { Radio1985Set } from './radio1985';

/** One recorded line in the manifest. */
interface VoiceClip { speaker: string; event: string; id: string; text: string; file: string }

/** A radio event, as src/game/radioEvents.ts gives it (only what the voices read). */
export type RadioEventLike = { t: number; priority: 1 | 2 | 3 | 4; by: { asset: string; template: string; voice?: string } | 'control'; is: string } & Record<string, unknown>;

/** The manifest's clips. */
const VOICE_CLIPS: readonly VoiceClip[] = (manifest as { clips: VoiceClip[] }).clips;

/** The clips' URLs, by file name (bundled; every manifest file once the paid month is in, tools/voices/README.md). */
export const VOICE_URLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(import.meta.glob('./voices/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .map(([p, url]) => [p.slice(p.lastIndexOf('/') + 1), url]));

/** The key a place is named by in the clips' ids, from its spoken name ("the post" is "post"). */
export function placeKeyOf(spokenAt: string): string {
  return spokenAt.trim().split(/\s+/).pop()!.toLowerCase();
}

/** The manifest's event and id stem for radio event `e` of mission `missionId`: the clips whose id is the stem and a
 * variant number. Null for an event with no line. */
function stemOf(e: RadioEventLike, missionId: string): { speaker: string; event: string; stem: string } | null {
  const sp = e.by === 'control' ? 'controller' : e.by.template, str = (k: string) => String(e[k] ?? '');
  switch (e.is) {
    case 'checkIn': case 'rollingIn': case 'weaponsAway': case 'takingFire': case 'returning': case 'ready':
      return { speaker: sp, event: e.is, stem: e.is };
    case 'kills': { const n = Number(e.n); return n >= 1 ? { speaker: sp, event: 'kills', stem: `kills-${n > 10 ? 'lots' : n}` } : null; }
    case 'down': return { speaker: 'controller', event: 'lost', stem: `lost-${str('template')}` };
    case 'waveIn': return { speaker: 'controller', event: 'wave', stem: `wave-${missionId}` };
    // A front's own: a column joining the enemy's line by its entry, the hold's attack spent, half our line on its
    // far edge, a mission in acts' next act.
    case 'columnJoins': return { speaker: 'controller', event: 'join', stem: `join-${missionId}-${str('entry')}` };
    case 'frontHeld': return { speaker: 'controller', event: 'held', stem: `held-${missionId}` };
    case 'frontEdge': return { speaker: 'controller', event: 'edge', stem: `edge-${missionId}` };
    case 'actBegins': return { speaker: 'controller', event: 'act', stem: `act-${missionId}-${str('act')}` };
    case 'aaSpotted': { const ev = e.kind === 'sa9' ? 'aaSa9' : 'aaShilka'; return { speaker: 'controller', event: ev, stem: ev }; }
    case 'landed': return { speaker: 'controller', event: 'landing', stem: 'landing' };
    case 'underAttack': case 'positionLost': return { speaker: 'controller', event: e.is, stem: `${e.is}-${placeKeyOf(str('at'))}` };
    case 'starAtRisk': {
      const star = str('star');
      if (star === 'keepOut') return { speaker: 'controller', event: 'starKeepOut', stem: `starKeepOut-${placeKeyOf(str('at'))}` };
      if (star === 'noLoss') return { speaker: 'controller', event: 'starNoLoss', stem: `starNoLoss-${str('template')}` };
      const ev = star === 'tempo' ? 'starTempo' : 'starSpend';
      return { speaker: 'controller', event: ev, stem: ev };
    }
    default: return null;
  }
}

/** The clips that can say event `e` (those generated), the wave's its own one. */
export function clipsFor(e: RadioEventLike, missionId: string, has: (file: string) => boolean = f => f in VOICE_URLS): VoiceClip[] {
  const s = stemOf(e, missionId);
  if (!s) return [];
  // A callsign's own voice (a second A-10, 'hog12', is not the first's): its clips are named by it.
  const voice = e.is === 'down' || (e.is === 'starAtRisk' && e.star === 'noLoss') ? e.voice : e.by === 'control' ? undefined : (e.by as { voice?: string }).voice;
  if (typeof voice === 'string') { const inner = has; has = f => inner(f) && f.includes(`-${voice}-`); }
  if (s.event === 'wave') return VOICE_CLIPS.filter(c => c.event === 'wave' && c.id === `${s.stem}-${Number(e.wave)}` && has(c.file));
  return VOICE_CLIPS.filter(c => c.speaker === s.speaker && c.event === s.event && c.id.startsWith(`${s.stem}-`) && /^\d+$/.test(c.id.slice(s.stem.length + 1)) && has(c.file));
}

/** One of `clips`, never `lastFile` when another can be had. */
export function pickOf(clips: readonly VoiceClip[], lastFile: string | null, random = Math.random): VoiceClip | null {
  const fresh = clips.length > 1 ? clips.filter(c => c.file !== lastFile) : clips;
  return fresh.length ? fresh[Math.floor(random() * fresh.length)]! : null;
}

/** A radio set: one line at a time through its sound (today's, RadioSet, or the 1985 one, Radio1985Set). */
export interface RadioOut {
  /** Whether a line is still heard. */
  readonly isSpeaking: boolean;
  /** Plays `buf` now, cutting any line; `onEnd` once it ends. Its length, s. */
  say(buf: AudioBuffer, onEnd: () => void): number;
  /** Cuts the line speaking. */
  cut(): void;
}

/** The set the page asks for (`style`: the `?radio=` switch, src/game/pageFlags.ts), its sound into `out`: today's
 * unless it asks for 1985's. Only the set asked for is built. */
export function makeRadioSet(ctx: BaseAudioContext, out: AudioNode, style: string | null): RadioOut {
  return style === '1985' ? new Radio1985Set(ctx, out) : new RadioSet(ctx, out);
}

/** The radio's output: a line played through its sound into `out`. */
export class RadioSet implements RadioOut {
  private readonly input: GainNode;
  private playing: { src: AudioBufferSourceNode; hiss: AudioBufferSourceNode; key: GainNode } | null = null;

  /** The set, its sound into `out`. */
  constructor(private readonly ctx: BaseAudioContext, out: AudioNode) {
    this.input = ctx.createGain();
    // A radio's band: 300 Hz to 3 kHz, a soft saturation, the band again after it.
    const drive = ctx.createGain(), shaper = ctx.createWaveShaper(), n = 1024, curve = new Float32Array(n), trim = ctx.createGain();
    for (let k = 0; k < n; k++) { const x = (k / (n - 1)) * 2 - 1; curve[k] = Math.tanh(2.2 * x) / Math.tanh(2.2); }
    shaper.curve = curve; drive.gain.value = 1.6; trim.gain.value = 0.9;
    this.input.connect(makeFilter(ctx, 'highpass', 300)).connect(makeFilter(ctx, 'lowpass', 3000)).connect(drive).connect(shaper)
      .connect(makeFilter(ctx, 'highpass', 280)).connect(makeFilter(ctx, 'lowpass', 3400)).connect(trim).connect(out);
  }

  /** Whether a line is still heard. */
  get isSpeaking(): boolean { return this.playing !== null; }

  /** Plays `buf` now, cutting any line; `onEnd` once it and its squelch tail end. Its length, s. */
  say(buf: AudioBuffer, onEnd: () => void): number {
    this.cut();
    const ctx = this.ctx, t = ctx.currentTime + 0.06, src = ctx.createBufferSource(), key = ctx.createGain();
    src.buffer = buf; src.connect(key).connect(this.input);
    key.gain.value = 1;
    const hiss = makeNoise(ctx, noiseOf(ctx).white), hg = ctx.createGain();
    hg.gain.setValueAtTime(0, ctx.currentTime); hg.gain.setValueAtTime(0.025, t - 0.05); hg.gain.setValueAtTime(0.025, t + buf.duration); hg.gain.linearRampToValueAtTime(0, t + buf.duration + 0.12);
    hiss.connect(hg).connect(this.input);
    this.click(t - 0.05); this.click(t + buf.duration + 0.02);
    src.start(t); hiss.start(ctx.currentTime); hiss.stop(t + buf.duration + 0.15);
    const me = { src, hiss, key };
    this.playing = me;
    hiss.onended = () => { key.disconnect(); hg.disconnect(); if (this.playing === me) { this.playing = null; onEnd(); } };
    return buf.duration + 0.2;
  }

  /** Cuts the line speaking (a priority 1 line coming in). */
  cut(): void {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    const t = this.ctx.currentTime;
    p.key.gain.setTargetAtTime(0, t, 0.01);
    p.src.stop(t + 0.05); p.hiss.stop(t + 0.05);
  }

  /** The squelch's click at `t`. */
  private click(t: number): void {
    const ctx = this.ctx, src = makeNoise(ctx, noiseOf(ctx).white), g = ctx.createGain();
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    src.connect(makeFilter(ctx, 'bandpass', 2400, 1.5)).connect(g).connect(this.input);
    src.start(t); src.stop(t + 0.04);
    src.onended = () => g.disconnect();
  }
}
