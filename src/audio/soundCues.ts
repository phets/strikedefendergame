/**
 * What is heard this frame that was not last frame (a video game's audio): the snapshot (src/render/view.ts) and its
 * HUD model (src/game/hudModel.ts) compared with the last frame's, into one-shot cues: a bomb or a shell landing (by its
 * size), an anti-aircraft missile fired, an enemy vehicle knocked out, our vehicles firing, the money earned, a purchase,
 * an asset ready again, an artillery battery firing, the position hit, a pause in or out, a wave coming, the
 * battle lost, and the paratroopers' (a canopy opening, a team landing on its roof, a held house's flag). Pure: it reads what the picture is handed, so the audio decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { Snapshot, Xyz } from '../contract/snapshot';
import { canopyAt } from './para';

/** A one-shot sound and where it is (none for the panels' own sounds). */
export type SoundCue =
  | { kind: 'impact'; at: Xyz; radius: number; offsetS?: number }
  | { kind: 'gunOpens'; at: Xyz; inS: number }
  | { kind: 'star'; isMet: boolean }
  | { kind: 'aaMissile'; at: Xyz }
  | { kind: 'knockedOut'; at: Xyz }
  | { kind: 'shotDown'; at: Xyz }
  | { kind: 'crash'; at: Xyz }
  | { kind: 'ourMissile'; at: Xyz }
  | { kind: 'ourShot'; at: Xyz; weapon: 'tow' | 'gun'; unit?: string }
  | { kind: 'battery'; heavy: boolean }
  | { kind: 'earned'; amount: number }
  | { kind: 'bought' }
  | { kind: 'ready' }
  | { kind: 'positionHit'; share: number }
  | { kind: 'pause'; isPaused: boolean }
  | { kind: 'countdown'; left: number }
  | { kind: 'waveBeaten' }
  | { kind: 'lost' }
  | { kind: 'canopyOpens'; at: Xyz }
  | { kind: 'touchdown'; at: Xyz }
  | { kind: 'flagUp'; at: Xyz };

/** How long before a wave comes it is warned of, s. */
const WAVE_WARN_S = 10;

/** How far ahead of the gun's opening its cue is given, s of the sound's clock: more than any device's output latency. */
export const GUN_LOOK_S = 0.5;

/** The alarm's least interval, s of game time. */
const ALARM_S = 3;

/** What the cues remember of the last frame. */
interface Memory {
  bursts: number; aaT: number; shots: number; money: number; wave: number; nextIn: number; inPlay: number[]; hold: number;
  isPaused: boolean; isLost: boolean; t: number; held: Map<string, Xyz>; down: Set<string>; falling: Map<string, Xyz>; missiles: Set<string>; states: string[]; artyInbound: Set<string>; stars: Map<string, string>;
}

/** The sound cue finder: hand it each frame's snapshot, it gives what started this frame. The first frame gives nothing. */
export class SoundCues {
  private m: Memory | null = null;
  /** When the alarm last sounded (game time): at most once every ALARM_S while the hold drains. */
  private alarmAt = -Infinity;
  /** The gun runs already cued: each flight's id and its opening time. */
  private gunsCued = new Set<string>();

  /** The cues of frame `s`. */
  next(s: Snapshot): SoundCue[] {
    const was = this.m, now = memoryOf(s);
    this.m = now;
    if (!was) return [];
    const out: SoundCue[] = [];
    // The bursts and shots are kept for a few seconds: what is new is what is newer than the last frame's newest.
    // A strike's blasts go off in a ripple (a few hundredths of a second apart): those new this frame keep their spacing,
    // on the sound's clock (game time over the speed), so a carpet rolls instead of landing as one boom.
    const fresh = s.bursts.filter(b => b.t > was.bursts), first = Math.min(...fresh.map(b => b.t)), speed = Math.max(0.1, s.clock.speed);
    for (const b of fresh) out.push(b.t > first ? { kind: 'impact', at: b, radius: b.radius, offsetS: (b.t - first) / speed } : { kind: 'impact', at: b, radius: b.radius });
    this.gunCues(s, out);
    // A star of the mission became certain, or was lost.
    for (const [id, st] of now.stars) if (was.stars.get(id) === 'open' && st !== 'open') out.push({ kind: 'star', isMet: st === 'met' });
    for (const m of s.aaMissiles) if (m.t > was.aaT) out.push({ kind: 'aaMissile', at: m.from });
    for (const q of s.unitShots ?? []) if (q.t > was.shots) out.push({ kind: 'ourShot', at: q.from, weapon: q.weapon, unit: q.unit });
    // (Ours too: one of our tanks knocked out at the front goes up as theirs do, S1.)
    for (const u of s.units) if (u.health <= 0 && !was.down.has(u.id)) out.push({ kind: 'knockedOut', at: u });
    for (const [id, at] of now.falling) if (!was.falling.has(id)) out.push({ kind: 'shotDown', at });
    for (const [id, at] of was.falling) if (!now.falling.has(id)) out.push({ kind: 'crash', at });
    for (const m of s.missiles) if (!was.missiles.has(m.id)) out.push({ kind: 'ourMissile', at: m });
    this.panelCues(s, was, now, out);
    this.paraCues(s, was, now, out);
    return out;
  }

  /** A gun pass's gun opening (AircraftPose.gunOpensAt, set by the picture on the A-10's pass: its first hit less the
   * rounds' time of flight), cued GUN_LOOK_S ahead with the time
   * left until it opens (`inS`, on the sound's clock), so its sound can be started when the picture's muzzle fire starts. */
  private gunCues(s: Snapshot, out: SoundCue[]): void {
    const speed = Math.max(0.1, s.clock.speed);
    if (s.clock.isPaused) return;
    for (const a of s.aircraft) {
      const opensAt = (a as { gunOpensAt?: number }).gunOpensAt, key = `${a.id}@${opensAt}`;
      if (opensAt === undefined || a.health <= 0 || this.gunsCued.has(key)) continue;
      const inS = (opensAt - s.clock.time) / speed;
      // Cued once, from GUN_LOOK_S before it opens; a run first seen after it opened (a skip ahead) stays silent.
      if (inS > GUN_LOOK_S || inS < -0.3) continue;
      this.gunsCued.add(key);
      out.push({ kind: 'gunOpens', at: { x: a.x, y: a.y, z: a.z }, inS });
    }
  }

  /** The paratroopers': each canopy opening as its time passes, each team landing on its roof, each house newly held. */
  private paraCues(s: Snapshot, was: Memory, now: Memory, out: SoundCue[]): void {
    const passed = (at: number) => was.t < at && at <= now.t;
    for (const d of s.para?.drops ?? []) {
      if (passed(d.t0)) out.push({ kind: 'canopyOpens', at: canopyAt(d, d.t0)! });
      if (passed(d.t1)) out.push({ kind: 'touchdown', at: d.to });
    }
    for (const [id, at] of now.held) if (!was.held.has(id)) out.push({ kind: 'flagUp', at });
  }

  /** The cues the panels and the position give. */
  private panelCues(s: Snapshot, was: Memory, now: Memory, out: SoundCue[]): void {
    const hud = s.hud;
    if (hud) {
      if (hud.money > was.money) out.push({ kind: 'earned', amount: hud.money - was.money });
      if (hud.money < was.money) out.push({ kind: 'bought' });
      // The wave's clock in its last WAVE_WARN_S: a tick as each whole second passes.
      const left = Math.ceil(now.nextIn);
      if (left >= 1 && left <= WAVE_WARN_S && left < Math.ceil(was.nextIn)) out.push({ kind: 'countdown', left });
      for (const w of was.inPlay) if (!now.inPlay.includes(w) && !hud.isLost) out.push({ kind: 'waveBeaten' });
      if (hud.isLost && !was.isLost) out.push({ kind: 'lost' });
      hud.assets.forEach((a, k) => {
        if (a.state.kind === 'ready' && was.states[k] && was.states[k] !== 'ready' && was.states[k] !== 'arriving') out.push({ kind: 'ready' });
      });
      for (const id of now.artyInbound) if (!was.artyInbound.has(id)) out.push({ kind: 'battery', heavy: id.includes('heavy') });
    }
    if (now.hold < was.hold - 1e-6 && (s.clock.time - this.alarmAt >= ALARM_S || now.hold <= 0)) { this.alarmAt = s.clock.time; out.push({ kind: 'positionHit', share: now.hold }); }
    if (s.clock.isPaused !== was.isPaused && !now.isLost) out.push({ kind: 'pause', isPaused: s.clock.isPaused });
  }
}

/** The newest `t` of a list, or -Infinity. */
const newest = (xs: readonly { t: number }[] | undefined) => (xs ?? []).reduce((m, q) => Math.max(m, q.t), -Infinity);

/** What frame `s` leaves for the next. */
function memoryOf(s: Snapshot): Memory {
  const hud = s.hud;
  return {
    bursts: newest(s.bursts), aaT: newest(s.aaMissiles), shots: newest(s.unitShots),
    money: hud?.money ?? 0, wave: hud?.wave ?? 0, nextIn: hud?.next?.inS ?? Infinity, inPlay: hud?.inPlay.map(w => w.wave) ?? [], hold: s.positions?.[0]?.hold ?? 1,
    isPaused: s.clock.isPaused, isLost: hud?.isLost ?? false, t: s.clock.time,
    // A held house's flag, on its roof's middle (its box's centre).
    held: new Map((s.para?.held ?? []).map(h => [h.id, { x: h.box[0] ?? 0, y: h.box[1] ?? 0, z: h.roof }])),
    down: new Set(s.units.filter(u => u.health <= 0).map(u => u.id)),
    // An aircraft shot down falls (its health 0) until it hits the ground: where it was last seen falling.
    falling: new Map(s.aircraft.filter(a => a.health <= 0).map(a => [a.id, { x: a.x, y: a.y, z: a.ground }])),
    missiles: new Set(s.missiles.map(m => m.id)),
    states: hud?.assets.map(a => a.state.kind) ?? [],
    stars: new Map((hud?.stars ?? []).map(st => [st.id, st.state])),
    // An artillery battery (an asset with no pass, no hit points) whose strike is now inbound has just fired.
    artyInbound: new Set(hud?.assets.filter(a => !a.hp && a.state.kind === 'inbound').map(a => a.spec.id) ?? []),
  };
}
