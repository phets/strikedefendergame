/**
 * The sound table keeps every cue's sound (a video game's audio): each one-shot cue played through the table, with the
 * effects, clips and buses stubbed, records what it calls (which sound, into which bus or placed chain, at what time
 * and level). The expected table was recorded from the 18-case `switch` the table replaced (main bfc6b007), so a
 * refactor that changes a sample, a gain, a timing or the cue a sound answers fails here.
 *
 * @module
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { earOf } from '../src/audio/hearing';
import { EXPECTED } from './soundCuesExpected';

const rec = vi.hoisted(() => {
  const log: string[] = [];
  const state = { isClipLoaded: true };
  /** A node's or value's short form for the log. */
  const fmt = (v: unknown): string => {
    if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
    if (v && typeof v === 'object' && '__tag' in v) return String((v as { __tag: string }).__tag);
    if (v && typeof v === 'object') return JSON.stringify(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x])));
    return String(v);
  };
  /** A fake node tagged `tag`: its connections logged. */
  const node = (tag: string): Record<string, unknown> => {
    const n: Record<string, unknown> = { __tag: tag };
    n.connect = (to: { __tag: string }) => { log.push(`${tag}->${to.__tag}`); return to; };
    return n;
  };
  /** A function that logs its call as `name(args)` (its first `skip` arguments, the context, left out) and returns `ret()`. */
  const fn = (name: string, ret: () => unknown = () => undefined, skip = 1) => (...args: unknown[]) => { log.push(`${name}(${args.slice(skip).map(fmt).join(', ')})`); return ret(); };
  return { log, state, fmt, node, fn };
});

vi.mock('../src/audio/sfx', () => {
  const names = ['playImpact', 'playBattery', 'playAaMissile', 'playShotDown', 'playKnockedOut', 'playOurShot', 'playEarned', 'playBought', 'playReady', 'playDenied', 'playPause', 'playWave', 'playAlarm', 'playLost', 'playCoin', 'playRelay', 'playPurchase', 'playPositionHit', 'playStamp', 'playWaveBeaten', 'playClockTick', 'playStarPing', 'playStarMet', 'playStarFailed', 'playWhoosh'];
  const m: Record<string, unknown> = Object.fromEntries(names.map(n => [n, rec.fn(`sfx.${n}`)]));
  m.makeFilter = (_ctx: unknown, type: string, hz: number) => rec.node(`filter(${type},${hz})`);
  m.freeAfter = rec.fn('freeAfter');
  m.soundTimeOf = () => 0;
  m.noiseOf = () => ({}); m.makeNoise = () => ({});
  return m;
});
vi.mock('../src/audio/blast', async orig => ({ ...(await orig<typeof import('../src/audio/blast')>()), playBlast: rec.fn('playBlast'), playCookOff: rec.fn('playCookOff') }));
vi.mock('../src/audio/clips', async orig => ({ ...(await orig<typeof import('../src/audio/clips')>()), playClip: rec.fn('playClip', () => rec.state.isClipLoaded), preloadClips: async () => {}, loadClips: async () => {} }));

import { playCue } from '../src/audio/cueSounds';

/** A fake audio context at time `now` (no device latency). */
const ctxAt = (now: number) => ({
  currentTime: now, baseLatency: 0, outputLatency: 0,
  createGain: () => { const n = rec.node('gain'); n.gain = { set value(v: number) { rec.log.push(`gain=${rec.fmt(v)}`); } }; return n; },
  createStereoPanner: () => { const n = rec.node('pan'); n.pan = { set value(v: number) { rec.log.push(`pan=${rec.fmt(v)}`); } }; return n; },
}) as unknown as AudioContext;

/** A bus tagged `tag` whose gain's moves are logged. */
const bus = (tag: string) => { const n = rec.node(tag); n.gain = { setTargetAtTime: (v: number, t: number, k: number) => rec.log.push(`${tag}.gain->${rec.fmt(v)}@${rec.fmt(t)}/${rec.fmt(k)}`) }; return n as unknown as GainNode; };
const buses = { world: bus('world'), music: bus('music'), panel: bus('panel'), radio: bus('radio') };
const music = { sting: rec.fn('music.sting', undefined, 0) } as never;
const ear = earOf({ at: { x: 0, y: 0 }, az: 0, el: Math.PI / 4, dist: 800 }, () => 0);
const at = { x: 300, y: 200, z: 0 };

/** Each case: its name, the cue, and how it is played (the clip loaded or not, the random draw, the music there). */
const CASES: { name: string; cue: Parameters<typeof playCue>[3]; isClipLoaded?: boolean; random?: number; hasMusic?: boolean; sameTime?: boolean; waitMs?: number }[] = [
  { name: 'impact large', cue: { kind: 'impact', at, radius: 90 } },
  { name: 'impact medium', cue: { kind: 'impact', at, radius: 30 } },
  { name: 'impact small', cue: { kind: 'impact', at, radius: 5 } },
  { name: 'impact small follower, skipped', cue: { kind: 'impact', at, radius: 5, offsetS: 0.05 }, sameTime: true, random: 0.3 },
  { name: 'impact small follower, heard', cue: { kind: 'impact', at, radius: 5, offsetS: 0.1 }, sameTime: true, random: 0.7 },
  { name: 'impact large follower', cue: { kind: 'impact', at, radius: 90 } },
  { name: 'impact large follower 2', cue: { kind: 'impact', at, radius: 90, offsetS: 0.1 }, sameTime: true },
  { name: 'gunOpens', cue: { kind: 'gunOpens', at, inS: 0.4 } },
  { name: 'star met', cue: { kind: 'star', isMet: true } },
  { name: 'star failed', cue: { kind: 'star', isMet: false } },
  { name: 'aaMissile', cue: { kind: 'aaMissile', at } },
  { name: 'aaMissile, no clip', cue: { kind: 'aaMissile', at }, isClipLoaded: false },
  { name: 'knockedOut', cue: { kind: 'knockedOut', at } },
  { name: 'ourShot tow', cue: { kind: 'ourShot', at, weapon: 'tow' } },
  { name: 'ourShot gun', cue: { kind: 'ourShot', at, weapon: 'gun' } },
  { name: 'shotDown', cue: { kind: 'shotDown', at } },
  { name: 'crash', cue: { kind: 'crash', at } },
  { name: 'ourMissile', cue: { kind: 'ourMissile', at } },
  { name: 'ourMissile, no clip', cue: { kind: 'ourMissile', at }, isClipLoaded: false },
  { name: 'battery heavy', cue: { kind: 'battery', heavy: true } },
  { name: 'battery light', cue: { kind: 'battery', heavy: false } },
  { name: 'earned', cue: { kind: 'earned', amount: 25 }, waitMs: 400 },
  { name: 'bought', cue: { kind: 'bought' } },
  { name: 'ready', cue: { kind: 'ready' } },
  { name: 'ready, no clip', cue: { kind: 'ready' }, isClipLoaded: false },
  { name: 'positionHit, held', cue: { kind: 'positionHit', share: 0.5 } },
  { name: 'positionHit, lost', cue: { kind: 'positionHit', share: 0 } },
  { name: 'countdown 5', cue: { kind: 'countdown', left: 5 } },
  { name: 'countdown 3', cue: { kind: 'countdown', left: 3 } },
  { name: 'waveBeaten', cue: { kind: 'waveBeaten' } },
  { name: 'pause in', cue: { kind: 'pause', isPaused: true } },
  { name: 'pause out', cue: { kind: 'pause', isPaused: false } },
  { name: 'lost, music', cue: { kind: 'lost' } },
  { name: 'lost, no music', cue: { kind: 'lost' }, hasMusic: false },
  { name: 'canopyOpens', cue: { kind: 'canopyOpens', at } },
  { name: 'touchdown', cue: { kind: 'touchdown', at } },
  { name: 'flagUp', cue: { kind: 'flagUp', at } },
];

/** What every case played, in order. */
function recordAll(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  let now = 100;
  for (const c of CASES) {
    if (!c.sameTime) now += 10;
    rec.state.isClipLoaded = c.isClipLoaded ?? true;
    const random = vi.spyOn(Math, 'random').mockReturnValue(c.random ?? 0.5);
    rec.log.length = 0;
    playCue(ctxAt(now), buses, ear, c.cue, c.hasMusic === false ? null : music);
    if (c.waitMs) vi.advanceTimersByTime(c.waitMs);
    random.mockRestore();
    out[c.name] = [...rec.log];
  }
  return out;
}

describe('the sound table', () => {
  beforeAll(() => { vi.useFakeTimers(); });
  afterAll(() => { vi.useRealTimers(); });

  it('plays every cue as the old switch did', () => {
    const got = recordAll();
    if (process.env.RECORD_SOUND_CUES) { console.log(JSON.stringify(got, null, 2)); return; }
    expect(got).toEqual(EXPECTED);
  });

  it('covers every cue kind', () => {
    const kinds = new Set(CASES.map(c => c.cue.kind));
    expect([...kinds].sort()).toEqual(['aaMissile', 'battery', 'bought', 'canopyOpens', 'countdown', 'crash', 'earned', 'flagUp', 'gunOpens', 'impact', 'knockedOut', 'lost', 'ourMissile', 'ourShot', 'pause', 'positionHit', 'ready', 'shotDown', 'star', 'touchdown', 'waveBeaten']);
  });
});
