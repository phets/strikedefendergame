/**
 * The music (a video game's audio), synthesised like a mid-1980s analogue score: a low drone that is always there, a
 * sixteenth-note bass ostinato and a pulse that rise with the danger (the enemy running, how close it is to the
 * position, the position's hold going), slow pad chords in the calm between waves, and stingers for a mission won and
 * lost. A menu theme for between missions (`menu`). It is scheduled a little ahead of the audio's clock each frame, so
 * it keeps time whatever the frame rate, and the game's speed never changes its tempo.
 *
 * @module
 */
import { makeFilter } from './sfx';

/** The tempo, beats a minute, and a sixteenth's length, s. */
const BPM = 96, SIXTEENTH = 60 / BPM / 4;
/** How far ahead notes are scheduled, s. */
const AHEAD = 0.25;

/** Notes as semitones from D2 (73.4 Hz). */
const hzOf = (semi: number) => 73.42 * 2 ** (semi / 12);

/** The chords, in D minor (semitones from D: root, third, fifth, and the bass's root), four bars each. */
const CHORDS: readonly (readonly number[])[] = [[0, 3, 7], [-2, 2, 5], [-5, -2, 2], [-3, 1, 4]];

/** The ostinato's pattern over a bar: semitones above the chord's root, null a rest. */
const OSTINATO: readonly (number | null)[] = [0, 0, 12, 0, 7, 0, 12, 0, 0, 0, 10, 0, 7, 0, 3, 5];

/** The mood: 0 calm to 1 the worst. */
interface Mood { danger: number }

/** The score, playing into `out`. */
export class Music {
  private readonly drone: GainNode; private readonly bass: GainNode; private readonly bassF: BiquadFilterNode;
  private readonly pad: GainNode; private readonly drum: GainNode;
  private stungAt = -Infinity;
  private step = 0; private nextAt = 0; private danger = 0; private isMenu = false;
  private readonly droneOscs: OscillatorNode[] = [];

  /** The score into `out` (the music bus). */
  constructor(private readonly ctx: BaseAudioContext, out: AudioNode) {
    // The score's trim, so it sits under the world at its worst (src/audio/levels.ts music-top).
    const trim = ctx.createGain(); trim.gain.value = 0.3; trim.connect(out);
    const lvl = (g: number) => { const n = ctx.createGain(); n.gain.value = g; n.connect(trim); return n; };
    this.drone = lvl(0.07); this.pad = lvl(0.12); this.drum = lvl(0); this.bass = lvl(0);
    this.bassF = makeFilter(ctx, 'lowpass', 400, 6); this.bassF.connect(this.bass);
    // The drone: D1 and A1 as detuned saws, low-passed, slowly breathing.
    const df = makeFilter(ctx, 'lowpass', 170, 1), breath = ctx.createOscillator(), bg = ctx.createGain();
    breath.frequency.value = 0.07; bg.gain.value = 90; breath.connect(bg).connect(df.frequency); breath.start();
    for (const [hz, det] of [[36.7, -6], [36.7, 6], [55, 0]] as const) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = det;
      o.connect(df); o.start(); this.droneOscs.push(o, breath);
    }
    df.connect(this.drone);
    this.nextAt = ctx.currentTime + 0.1;
  }

  /** Sets the mood (glided over a few seconds: the music builds, it never jumps). */
  setMood(m: Mood): void { this.danger += (Math.max(0, Math.min(1, m.danger)) - this.danger) * 0.02; }

  /** The menu's theme in place of the battle's score (or back). */
  menu(isOn: boolean): void { this.isMenu = isOn; }

  /** Schedules the notes due before the clock's next look ahead (call each frame). */
  tick(): void {
    const t = this.ctx.currentTime, d = this.danger, battle = this.isMenu ? 0 : 1;
    this.bass.gain.setTargetAtTime(battle * (0.05 + 0.55 * d), t, 0.5);
    this.bassF.frequency.setTargetAtTime(250 + 2200 * d * d, t, 0.5);
    this.drum.gain.setTargetAtTime(battle * Math.max(0, d - 0.3) * 1.6, t, 0.5);
    this.pad.gain.setTargetAtTime(this.isMenu ? 0.16 : 0.13 * (1 - d), t, 0.8);
    if (this.nextAt < t) this.nextAt = t + 0.05;
    while (this.nextAt < t + AHEAD) { this.note(this.step, this.nextAt); this.step++; this.nextAt += SIXTEENTH; }
  }

  /** The notes of sixteenth `k` at `at`. */
  private note(k: number, at: number): void {
    const bar = Math.floor(k / 16), chord = CHORDS[Math.floor(bar / 4) % CHORDS.length]!, pos = k % 16;
    const o = OSTINATO[pos];
    if (o !== null && o !== undefined && !this.isMenu) this.pluck(hzOf(chord[0]! + o), at);
    if (pos === 0 && bar % 4 === 0) for (const s of chord) this.padNote(hzOf(s + 24), at, SIXTEENTH * 64);
    if (this.isMenu && pos % 4 === 0) this.bell(hzOf(chord[(pos / 4) % 3]! + 36 + (bar % 2 ? 12 : 0)), at);
    if (!this.isMenu && (pos === 0 || pos === 6 || pos === 10)) this.thump(at, pos === 0 ? 1 : 0.6);
    if (!this.isMenu && this.danger > 0.6 && pos % 2 === 1) this.tick16(at);
  }

  /** A bass pluck: a square through the ostinato's filter. */
  private pluck(hz: number, at: number): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'square'; o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.6, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, at + SIXTEENTH * 0.9);
    o.connect(g).connect(this.bassF); o.start(at); o.stop(at + SIXTEENTH);
  }

  /** A pad's note: two detuned saws, slow in, slow out. */
  private padNote(hz: number, at: number, lenS: number): void {
    const g = this.ctx.createGain(), f = makeFilter(this.ctx, 'lowpass', 1200, 0.5);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.25, at + lenS * 0.3); g.gain.linearRampToValueAtTime(0, at + lenS);
    f.connect(g).connect(this.pad);
    for (const det of [-8, 8]) { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = det; o.connect(f); o.start(at); o.stop(at + lenS + 0.1); }
  }

  /** The menu's bell: a sine with a fifth above, ringing. */
  private bell(hz: number, at: number): void {
    for (const [m, l] of [[1, 0.3], [3.01, 0.08]] as const) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = hz * m; g.gain.setValueAtTime(l, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
      o.connect(g).connect(this.pad); o.start(at); o.stop(at + 1.7);
    }
  }

  /** The pulse's low drum: a falling sine. */
  private thump(at: number, level: number): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(40, at + 0.25);
    g.gain.setValueAtTime(level, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    o.connect(g).connect(this.drum); o.start(at); o.stop(at + 0.35);
  }

  /** A high tick on the off sixteenths when it is worst. */
  private tick16(at: number): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = makeFilter(this.ctx, 'highpass', 6000);
    o.type = 'square'; o.frequency.value = 8000;
    g.gain.setValueAtTime(0.06, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
    o.connect(f).connect(g).connect(this.drum); o.start(at); o.stop(at + 0.04);
  }

  /** The stinger of a mission ended: won, a rising major chord with a bell for each star; lost, a falling minor one. The score stops under it. */
  sting(isWon: boolean, stars = 1): void {
    const t = this.ctx.currentTime;
    // Once for an ending (the result screen and the battle's own loss can both ask).
    if (t - this.stungAt < 5) return;
    this.stungAt = t;
    this.bass.gain.setTargetAtTime(0, t, 0.1); this.drum.gain.setTargetAtTime(0, t, 0.1);
    const chord = isWon ? [0, 4, 7, 12] : [0, 3, 6, 10];
    chord.forEach((s, k) => this.padNote(hzOf(s + 24), t + (isWon ? k * 0.12 : 0), 4));
    // A bell for each star earned, rising.
    if (isWon) for (let k = 0; k < Math.max(1, Math.min(3, stars)); k++) this.bell(hzOf(36 + 12 + [0, 7, 12][k]!), t + 0.5 + 0.35 * k);
  }
}

/** The danger the music hears in a frame: the enemy running (a share of a full wave's), how near the nearest is to
 * the position (within 3 km), and the position's hold lost; 0 to 1. */
export function dangerOf(o: { running: number; nearestM: number; hold: number }): number {
  const many = Math.min(1, o.running / 20), near = Math.max(0, 1 - o.nearestM / 3000), hurt = 1 - o.hold;
  return Math.min(1, 0.25 * many + 0.45 * near + 0.6 * hurt);
}
