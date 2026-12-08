/**
 * The video game's tests: the sounds as heard from the camera, and the cues of each frame (src/audio/hearing.ts, soundCues.ts, engines.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { dopplerOf, earOf, heardAt } from '../src/audio/hearing';
import { SoundCues } from '../src/audio/soundCues';
import { ENGINE_SOUNDS } from '../src/audio/engines';
import { canopyAt } from '../src/audio/para';
import { GUN_LOOK_S } from '../src/audio/soundCues';
import { gunStartOf, latencyOf } from '../src/audio/clips';
import type { Snapshot } from '../src/contract/snapshot';
import type { HudModel } from '../src/game/hudModel';

const flat = () => 0;
/** A camera looking north at the origin from 800 m, tilted 45°. */
const cam = { at: { x: 0, y: 0 }, az: 0, el: Math.PI / 4, dist: 800 };

describe('audio: heard from the camera', () => {
  it('places the eye behind and above the point looked at, its right to the east', () => {
    const e = earOf(cam, flat);
    expect(e.eye.y).toBeLessThan(0);
    expect(e.eye.z).toBeGreaterThan(500);
    expect(e.right.x).toBeCloseTo(1);
  });

  it('is louder close and centred, quieter far off, and pans east to the right', () => {
    const e = earOf(cam, flat);
    const mid = heardAt(e, { x: 0, y: 0, z: 0 }, 500), far = heardAt(e, { x: 0, y: 5000, z: 0 }, 500), east = heardAt(e, { x: 600, y: 0, z: 0 }, 500);
    expect(mid.gain).toBeGreaterThan(far.gain * 3);
    expect(far.lowHz).toBeLessThan(mid.lowHz);
    expect(east.pan).toBeGreaterThan(0.3);
    expect(heardAt(e, { x: -600, y: 0, z: 0 }, 500).pan).toBeLessThan(-0.3);
  });

  it('raises the pitch closing and lowers it going away, within bounds', () => {
    expect(dopplerOf(1000, 900, 0.5)).toBeGreaterThan(1.3);
    expect(dopplerOf(900, 1000, 0.5)).toBeLessThan(0.8);
    expect(dopplerOf(1e6, 0, 0.01)).toBeLessThanOrEqual(2);
    expect(dopplerOf(5, 5, 0)).toBe(1);
  });

  it('gives every aircraft model of the roster its own engine sound', () => {
    const models = ['a10', 'f16', 'f111', 'b52', 'f4g', 'ah1', 'c130'];
    for (const m of models) expect(ENGINE_SOUNDS[m]).toBeDefined();
    expect(new Set(models.map(m => JSON.stringify(ENGINE_SOUNDS[m]))).size).toBe(models.length);
  });
});

/** A HUD with `money`, wave `wave`, and the artillery battery `arty` inbound or ready. */
const hud = (money: number, wave: number, arty: 'ready' | 'inbound', lost = false) => ({
  assets: [{ spec: { id: 'heavy' }, state: { kind: arty, inS: 5 }, hp: null }], money, wave, isLost: lost,
  // The next wave comes in 30 s at wave 0, in 8 s at wave 1 (inside the warning).
  next: { at: { x: 0, y: 0 }, inS: wave === 1 ? 8 : 30, mix: [] }, inPlay: wave === 1 ? [] : [{ wave: 0 }],
}) as unknown as HudModel;
/** A snapshot at `t` with `bursts`, `hud` and the position's hold. */
const snap = (t: number, o: { bursts?: { t: number; radius: number }[]; hud?: HudModel; hold?: number; paused?: boolean; dead?: boolean } = {}): Snapshot => ({
  clock: { time: t, speed: 1, isPaused: !!o.paused }, camera: cam,
  units: [{ id: 'v1', type: 't72', side: 'theirs', x: 0, y: 0, z: 0, heading: 0, turret: 0, gun: 0, speed: 5, number: 1, health: o.dead ? 0 : 1, body: 4 }],
  bursts: (o.bursts ?? []).map(b => ({ ...b, x: 0, y: 0, z: 0 })), marks: [], aircraft: [], missiles: [], aaGuns: [], aaMissiles: [],
  positions: [{ id: 'p0', x: 0, y: 0, radius: 100, hold: o.hold ?? 1, inside: 0 }], hud: o.hud ?? hud(0, 0, 'ready'),
});

describe('audio: what began this frame', () => {
  it('gives nothing on the first frame, then each new burst once', () => {
    const c = new SoundCues();
    expect(c.next(snap(1, { bursts: [{ t: 0.5, radius: 30 }] }))).toEqual([]);
    const k = c.next(snap(1.1, { bursts: [{ t: 0.5, radius: 30 }, { t: 1.05, radius: 60 }] }));
    expect(k).toEqual([{ kind: 'impact', at: expect.objectContaining({ t: 1.05 }), radius: 60 }]);
    expect(c.next(snap(1.2, { bursts: [{ t: 0.5, radius: 30 }, { t: 1.05, radius: 60 }] }))).toEqual([]);
  });

  it('keeps a ripple of blasts spaced as they went off, and hears a star met or lost', () => {
    const c = new SoundCues();
    c.next(snap(1));
    const k = c.next(snap(1.2, { bursts: [0, 1, 2].map(n => ({ t: 1.02 + n * 0.08, radius: 60 })) }));
    expect(k.map(q => (q.kind === 'impact' ? q.offsetS ?? 0 : -1)).map(v => +v.toFixed(2))).toEqual([0, 0.08, 0.16]);
    const star = (state: 'open' | 'met' | 'failed') => ({ ...hud(0, 0, 'ready'), stars: [{ id: 's1', picto: '', label: '', target: '', now: '', state }] });
    const d = new SoundCues();
    d.next(snap(1, { hud: star('open') }));
    expect(d.next(snap(1.1, { hud: star('met') })).filter(q => q.kind === 'star')).toEqual([{ kind: 'star', isMet: true }]);
  });

  it('sounds the alarm at most once every few seconds while the hold drains', () => {
    const c = new SoundCues(), hits = (t: number, hold: number) => c.next(snap(t, { hold })).filter(q => q.kind === 'positionHit').length;
    c.next(snap(1));
    expect(hits(1.1, 0.9) + hits(1.2, 0.8) + hits(1.3, 0.7)).toBe(1);
    expect(hits(5, 0.6)).toBe(1);
  });

  it('hears the money, a purchase, the wave clock, a wave beaten, the battery firing, a kill, the position hit, the pause and the loss', () => {
    const c = new SoundCues();
    c.next(snap(1));
    const kinds = (s: Snapshot) => c.next(s).map(q => q.kind);
    expect(kinds(snap(2, { hud: hud(100, 0, 'ready') }))).toEqual(['earned']);
    expect(kinds(snap(3, { hud: hud(50, 1, 'inbound') }))).toEqual(['bought', 'countdown', 'waveBeaten', 'battery']);
    expect(kinds(snap(4, { hud: hud(50, 1, 'inbound'), dead: true, hold: 0.8 }))).toEqual(['knockedOut', 'positionHit']);
    expect(kinds(snap(4, { hud: hud(50, 1, 'inbound'), dead: true, hold: 0.8, paused: true }))).toEqual(['pause']);
    expect(kinds(snap(4, { hud: hud(50, 1, 'inbound', true), dead: true, hold: 0, paused: true }))).toEqual(['lost', 'positionHit']);
  });
});

describe('audio: an aircraft shot down, and our missiles', () => {
  it('hears it hit as it starts to fall, its crash where it falls out of the picture, and each missile away once', () => {
    const c = new SoundCues(), plane = (h: number) => ({ id: 'fall0', x: 10, y: 20, z: 300, ground: 5, heading: 0, health: h });
    const at = (t: number, aircraft: unknown[], missiles: unknown[] = []) => c.next({ ...snap(t), aircraft, missiles } as Snapshot).map(q => q.kind);
    at(1, []);
    expect(at(2, [plane(0)], [{ id: 'm1', x: 0, y: 0, z: 50, heading: 0, climb: 0 }])).toEqual(['shotDown', 'ourMissile']);
    expect(at(3, [plane(0)], [{ id: 'm1', x: 0, y: 0, z: 50, heading: 0, climb: 0 }])).toEqual([]);
    expect(at(4, [])).toEqual(['crash']);
  });
});

describe('audio: the A-10 gun heard as it opens, ahead of its hits', () => {
  // A gun pass's pose: its gun opens at gunOpensAt, its first round lands `tof` later (the rounds' time of flight).
  const releaseAt = 20, fall = 0.4;
  /** Runs frames every `frameS` of game time at `speed` and returns, for a device of `latencyS`, how long before the
   * first hit (on the sound's clock) the gun's sound is heard. */
  const leadOf = (speed: number, latencyS: number, frameS: number) => {
    const c = new SoundCues(), hog = { id: 'hog0', model: 'a10', gunOpensAt: releaseAt, x: 0, y: 0, z: 150, ground: 0, heading: 0, health: 1 };
    for (let t = 18, audioNow = 100; t < releaseAt + 1; t += frameS, audioNow += frameS / speed) {
      const q = c.next({ ...snap(t), clock: { time: t, speed, isPaused: false }, aircraft: [hog] } as Snapshot).find(k => k.kind === 'gunOpens');
      if (!q || q.kind !== 'gunOpens') continue;
      const start = gunStartOf(audioNow, q.inS, latencyS), heard = start + latencyS, firstHit = audioNow + (releaseAt + fall - t) / speed;
      return { lead: firstHit - heard, isNotPast: start >= audioNow };
    }
    return null;
  };

  it('is heard fall/speed before the first hit, whatever the device latency, scheduled never in the past', () => {
    for (const latencyS of [0, 0.02, 0.1, 0.2, 0.35]) for (const frameS of [1 / 60, 1 / 20]) {
      const r = leadOf(1, latencyS, frameS)!;
      expect(r.lead).toBeCloseTo(fall, 6);
      expect(r.isNotPast).toBe(true);
    }
    expect(leadOf(2, 0.2, 1 / 30)!.lead).toBeCloseTo(fall / 2, 6);
  });

  it('is cued once a run, at most GUN_LOOK_S ahead, and not for a run first seen long after it opened', () => {
    const c = new SoundCues(), hog = (r: number) => ({ id: 'hog0', model: 'a10', gunOpensAt: r, x: 0, y: 0, z: 150, ground: 0, heading: 0, health: 1 });
    const at = (t: number, r: number) => c.next({ ...snap(t), aircraft: [hog(r)] } as Snapshot).filter(q => q.kind === 'gunOpens');
    at(1, 5);
    expect(at(5 - GUN_LOOK_S - 0.1, 5)).toEqual([]);
    expect(at(5 - 0.3, 5)).toHaveLength(1);
    expect(at(5 - 0.2, 5)).toEqual([]);
    expect(at(30, 29)).toEqual([]);
    expect(latencyOf({ baseLatency: 0.01, outputLatency: 0.19 })).toBeCloseTo(0.2, 9);
    expect(latencyOf({})).toBe(0);
  });
});

describe('audio: a near miss whooshes past as it passes the camera', () => {
  it('peaks at the chunk\'s pass on the sound\'s clock, early by the device latency', async () => {
    const { soundTimeOf } = await import('../src/audio/sfx');
    // Thrown 1.2 s of game time before it passes, the game at 2x: heard 0.6 s from now, started 0.2 s early.
    expect(soundTimeOf(50, 11.2, 10, 2, 0.2)).toBeCloseTo(50.4, 9);
    expect(soundTimeOf(50, 11.2, 10, 1, 0)).toBeCloseTo(51.2, 9);
  });
});

describe('audio: the paratroopers', () => {
  const drop = { id: 'k1-0', from: { x: 0, y: 0, z: 200 }, to: { x: 100, y: 0, z: 10 }, t0: 2, t1: 12, side: 1 };
  const para = (held: string[]) => ({ drops: [drop], cloths: [], held: held.map(id => ({ id, box: [100, 0, 5, 4, 1, 0], ground: 0, roof: 10 })) });
  const at = (t: number, held: string[] = []) => ({ ...snap(t), para: para(held) }) as Snapshot;
  it("hears a canopy open where it is let go, the team land on its roof, and a held house's flag go up, each once", () => {
    const c = new SoundCues(), kinds = (s: Snapshot) => c.next(s).filter(q => ['canopyOpens', 'touchdown', 'flagUp'].includes(q.kind));
    c.next(at(1));
    expect(kinds(at(2.1))).toEqual([{ kind: 'canopyOpens', at: { x: 0, y: 0, z: 200 } }]);
    expect(kinds(at(5))).toEqual([]);
    expect(kinds(at(12.05))).toEqual([{ kind: 'touchdown', at: drop.to }]);
    expect(kinds(at(12.1, ['para1']))).toEqual([{ kind: 'flagUp', at: { x: 100, y: 0, z: 10 } }]);
    expect(kinds(at(12.2, ['para1']))).toEqual([]);
  });
  it('gives no paratrooper cue on a frame with no drops', () => {
    const c = new SoundCues();
    c.next(snap(1));
    expect(c.next(snap(20)).filter(q => ['canopyOpens', 'touchdown', 'flagUp'].includes(q.kind))).toEqual([]);
  });
  it('places a gliding canopy on its line, and nowhere before it opens or after it lands', () => {
    expect(canopyAt(drop, 7)).toEqual({ x: 50, y: 0, z: 105 });
    expect(canopyAt(drop, 1)).toBeNull();
    expect(canopyAt(drop, 12)).toBeNull();
  });
  it('glides on a recorded flutter alone, and the C-130 on its recorded drone', () => {
    expect(ENGINE_SOUNDS.canopy!.clip).toMatchObject({ name: 'para-flutter', synth: 0 });
    expect(ENGINE_SOUNDS.c130!.clip?.name).toBe('loop-c130');
  });
});
