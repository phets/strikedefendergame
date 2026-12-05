/**
 * Each one-shot cue's sound (a video game's audio): one row per kind of `SoundCue` (src/audio/soundCues.ts), so a new
 * sound is a new cue kind and its row here; TypeScript refuses a kind with no row. The world's sounds are placed where
 * they happen and arrive late with the distance; the HUD's moments (the UI expert's table, pause-README.md 2) play into
 * the panels' bus, each its one sound, timed to its motion. It decides nothing.
 *
 * @module
 */
import type { Xyz } from '../render/view';
import type { SoundCue } from './soundCues';
import type { Music } from './music';
import { heardAt, type Ear } from './hearing';
import * as sfx from './sfx';
import { blast, cookOff, sizeOf } from './blast';
import { gunStartOf, latencyOf, playClip } from './clips';
import { noteHeard } from './heard';

/** The buses a sound plays into. */
export interface Buses { world: GainNode; music: GainNode; panel: GainNode; radio: GainNode }

/** What a cue's sound is played with: the context, the buses, the camera's ear, the score (null before it starts), and
 * when a sound at a point arrives (its distance over the speed of sound). */
interface SoundEnv { ctx: AudioContext; b: Buses; ear: Ear; music: Music | null; late(p: Xyz): number }

/** The sound of one kind of cue. */
type SoundOf<K extends SoundCue['kind']> = (e: SoundEnv, c: Extract<SoundCue, { kind: K }>) => void;

/** A strike's ripple: a blast within RIPPLE_S of the last of its size follows it (src/audio/blast.ts), the last's time by size. */
const RIPPLE_S = 0.3, ripple = new Map<string, number>();

/** Every cue kind's sound. */
const SOUNDS: { [K in SoundCue['kind']]: SoundOf<K> } = {
  impact: ({ ctx, b, ear, late }, c) => {
    const t = late(c.at) + (c.offsetS ?? 0), size = sizeOf(c.radius), isFollower = t - (ripple.get(size) ?? -Infinity) < RIPPLE_S;
    ripple.set(size, t);
    // A gun run's rounds land a few hundredths apart: every other one of a close pair is heard, the rip carries the rest.
    if (size === 'small' && isFollower && Math.random() < 0.5) return;
    blast(ctx, placed(ctx, b.world, ear, c.at, 500), c.radius, t, isFollower);
    if (size !== 'small' && !isFollower) hitHard(b, t);
  },
  gunOpens: ({ ctx, b, ear }, c) => gunRip(ctx, b, ear, c.at, c.inS),
  star: ({ ctx, b }, c) => { if (c.isMet) sfx.starMet(ctx, b.panel); else sfx.starFailed(ctx, b.panel); },
  // A missile's launch: a real one recorded (src/audio/clips), the enemy's heavier launcher pitched down; its synthesis under it.
  aaMissile: ({ ctx, b, ear, late }, c) => {
    const o = placed(ctx, b.world, ear, c.at, 400);
    sfx.aaMissile(ctx, o, late(c.at));
    playClip(ctx, o, 'launch-', { t: late(c.at), rate: 0.7, gain: 0.6 });
  },
  knockedOut: ({ ctx, b, ear, late }, c) => cookOff(ctx, placed(ctx, b.world, ear, c.at, 400), late(c.at)),
  ourShot: ({ ctx, b, ear, late }, c) => sfx.ourShot(ctx, placed(ctx, b.world, ear, c.at, 400), c.weapon, late(c.at)),
  shotDown: ({ ctx, b, ear, late }, c) => sfx.shotDown(ctx, placed(ctx, b.world, ear, c.at, 500), late(c.at)),
  crash: ({ ctx, b, ear, late }, c) => {
    blast(ctx, placed(ctx, b.world, ear, c.at, 600), 70, late(c.at));
    cookOff(ctx, placed(ctx, b.world, ear, c.at, 600), late(c.at) + 0.3);
    hitHard(b, late(c.at));
  },
  ourMissile: ({ ctx, b, ear, late }, c) => {
    const o = placed(ctx, b.world, ear, c.at, 400);
    if (!playClip(ctx, o, 'launch-', { t: late(c.at), gain: 0.6 })) sfx.ourShot(ctx, o, 'tow', late(c.at));
  },
  // The guns beyond the map: their recorded report, dulled by the distance, over the synthesised thud.
  battery: ({ ctx, b }, c) => {
    sfx.battery(ctx, b.world, c.heavy);
    const far = sfx.filter(ctx, 'lowpass', c.heavy ? 700 : 1000); far.connect(b.world); sfx.freeAfter(ctx, far, 6);
    playClip(ctx, far, 'fire-arty-', { rate: c.heavy ? 0.8 : 1, gain: c.heavy ? 0.55 : 0.45 });
  },
  earned: ({ ctx, b }, c) => earn(ctx, b.panel, c.amount),
  bought: ({ ctx, b }) => sfx.purchase(ctx, b.panel),
  ready: ({ ctx, b }) => { if (!playClip(ctx, b.panel, 'shelf-ready')) sfx.relay(ctx, b.panel); },
  positionHit: ({ ctx, b }, c) => { if (c.share <= 0) sfx.alarm(ctx, b.panel, c.share); else sfx.positionHit(ctx, b.panel); },
  countdown: ({ ctx, b }, c) => sfx.clockTick(ctx, b.panel, c.left <= 3),
  waveBeaten: ({ ctx, b }) => sfx.waveBeaten(ctx, b.panel),
  pause: ({ ctx, b }, c) => sfx.pause(ctx, b.panel, c.isPaused),
  // The battle lost: the score's stinger (the endless battle has no result screen to give it).
  lost: ({ ctx, b, music }) => { if (music) music.sting(false); else sfx.lost(ctx, b.panel); },
};

/** Plays cue `c`, heard by `ear`, into buses `b`. */
export function playCue(ctx: AudioContext, b: Buses, ear: Ear, c: SoundCue, music: Music | null): void {
  noteHeard(c.kind);
  // A sound far off arrives late (its distance over the speed of sound): the flash, then the boom.
  const late = (p: Xyz) => ctx.currentTime + Math.min(3, heardAt(ear, p, 1).distM / 343);
  (SOUNDS[c.kind] as (e: SoundEnv, c: SoundCue) => void)({ ctx, b, ear, music, late }, c);
}

/** A chain for a one-shot heard at `p`: its level, the air's dulling and its pan, into `out`. */
function placed(ctx: AudioContext, out: AudioNode, ear: Ear, p: Xyz, refM: number): AudioNode {
  const h = heardAt(ear, p, refM), g = ctx.createGain(), pan = ctx.createStereoPanner(), air = sfx.filter(ctx, 'lowpass', h.lowHz);
  g.gain.value = h.gain; pan.pan.value = h.pan;
  air.connect(pan).connect(g).connect(out);
  // Freed once its sound has ended (the longest one-shot is under 8 s).
  sfx.freeAfter(ctx, g, 8);
  return air;
}

/** The A-10's gun opening at `at`, `inS` from now: its rip, tight (its take's opening quiet skipped), heard with the
 * picture's muzzle fire, ahead of the rounds' hits (no travel delay added: the picture and the sound start together). */
function gunRip(ctx: AudioContext, b: Buses, ear: Ear, at: Xyz, inS: number): void {
  playClip(ctx, placed(ctx, b.world, ear, at, 900), 'gun-a10-', { t: gunStartOf(ctx.currentTime, inS, latencyOf(ctx)), gain: 0.7, isTight: true });
}

/** A big blast hits: the music dips for about 400 ms at `t` so the explosion lands clear of it. */
function hitHard(b: Buses, t: number): void {
  const g = b.music.gain;
  g.setTargetAtTime(0.25, t, 0.01);
  g.setTargetAtTime(0.8, t + 0.4, 0.2);
}

/** The money coming in within a 400 ms window, summed, and its tick's timer (the chits merge: pause-README 2.1). */
let earning: { sum: number; timer: ReturnType<typeof setTimeout> | null } = { sum: 0, timer: null };

/** Money in: its coin tick as the HUD's chit reaches the counter (520 ms), the chits of 400 ms one sum. */
function earn(ctx: AudioContext, out: AudioNode, amount: number): void {
  earning.sum += amount;
  if (earning.timer) return;
  earning.timer = setTimeout(() => { sfx.coin(ctx, out, earning.sum, ctx.currentTime + 0.12); earning = { sum: 0, timer: null }; }, 400);
}
