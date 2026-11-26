/**
 * The radio calls a frame gives (a video game's audio): what the pilots, the batteries and the forward controller say,
 * found by comparing the HUD model (src/game/hudModel.ts) with the last frame's. A pilot checks in when his strike is
 * ordered, calls off target when it has landed, calls taking fire when his hit points drop, and the controller calls
 * him lost when he is shot down; a battery calls "shot" when it fires and "splash" a few seconds before its rounds
 * land; the controller acknowledges a check-in, comes on the air as the mission opens, and warns of each wave before it comes. Short phrases, babbled (never words the player
 * must understand, never instructions). Pure.
 *
 * @module
 */
import type { HudModel } from '../game/hudModel';
import { WAVE_WARN_S } from './cues';

/** Who speaks: an aircraft's pilot (by its model, for his voice), a battery, or the forward controller. */
export type Speaker = { kind: 'pilot'; model: string; asset: string } | { kind: 'battery'; asset: string } | { kind: 'fac' };

/** What is said: the call, by whom (the call names the phrase's shape, its syllables). */
export type CallKind = 'onStation' | 'checkIn' | 'ack' | 'offTarget' | 'takingFire' | 'lost' | 'shot' | 'splash' | 'wave';

/** A call: what, by whom, and how urgent (an urgent call is never dropped, and pushes in first). */
export interface RadioCall { kind: CallKind; speaker: Speaker; isUrgent: boolean }

/** Seconds before a battery's rounds land that it calls "splash". */
export const SPLASH_S = 5;

/** The controller. */
const FAC: Speaker = { kind: 'fac' };

/** An asset as the radio remembers it. */
interface Was { state: string; inS: number; hp: number }

/** The radio's call finder: hand it each frame's HUD model, it gives the calls begun this frame. */
export class RadioCalls {
  private was = new Map<string, Was>();
  private wave = -1;
  private nextIn = Infinity;

  /** The calls of frame `hud` (none on the first). */
  next(hud: HudModel | undefined): RadioCall[] {
    if (!hud) return [];
    const out: RadioCall[] = [], first = this.wave < 0, now = new Map<string, Was>();
    for (const a of hud.assets) {
      if (a.state.kind === 'arriving') continue;
      const id = a.spec.id, inS = 'inS' in a.state ? a.state.inS : 0, hp = a.hp?.now ?? 0;
      now.set(id, { state: a.state.kind, inS, hp });
      const w = this.was.get(id);
      if (first || !w) continue;
      const isAir = !!a.hp, model = (a.spec as { model?: string }).model ?? 'f16';
      const me: Speaker = isAir ? { kind: 'pilot', model, asset: id } : { kind: 'battery', asset: id };
      if (a.state.kind === 'inbound' && w.state !== 'inbound') {
        if (isAir) out.push({ kind: 'checkIn', speaker: me, isUrgent: false }, { kind: 'ack', speaker: FAC, isUrgent: false });
        else out.push({ kind: 'shot', speaker: me, isUrgent: false });
      }
      if (!isAir && a.state.kind === 'inbound' && w.state === 'inbound' && w.inS > SPLASH_S && inS <= SPLASH_S) out.push({ kind: 'splash', speaker: me, isUrgent: false });
      if (isAir && w.state === 'inbound' && a.state.kind === 'rearming') out.push({ kind: 'offTarget', speaker: me, isUrgent: false });
      if (isAir && a.state.kind !== 'down' && hp < w.hp) out.push({ kind: 'takingFire', speaker: me, isUrgent: true });
      if (a.state.kind === 'down' && w.state !== 'down') out.push({ kind: 'lost', speaker: FAC, isUrgent: true });
    }
    // The controller on the air as the mission opens, and again WAVE_WARN_S before each wave comes.
    const nextIn = hud.next?.inS ?? Infinity;
    if (first) out.push({ kind: 'onStation', speaker: FAC, isUrgent: false });
    else if (nextIn <= WAVE_WARN_S && this.nextIn > WAVE_WARN_S) out.push({ kind: 'wave', speaker: FAC, isUrgent: false });
    this.was = now; this.wave = hud.wave; this.nextIn = nextIn;
    return out;
  }
}

/** A queue of calls: one on the air at a time, an urgent one first, a routine one dropped once it is stale. */
export class RadioQueue {
  private q: { call: RadioCall; at: number }[] = [];
  private busyUntil = 0;

  /** Adds `calls` heard at time `t` (s, the audio's clock). */
  add(calls: readonly RadioCall[], t: number): void {
    for (const call of calls) {
      // One "taking fire" per pilot waiting is enough.
      if (call.kind === 'takingFire' && this.q.some(w => w.call.kind === 'takingFire' && sameSpeaker(w.call.speaker, call.speaker))) continue;
      if (call.isUrgent) this.q.splice(this.q.findIndex(w => !w.call.isUrgent) >>> 0, 0, { call, at: t });
      else this.q.push({ call, at: t });
    }
  }

  /** The call to put on the air at `t`, if the air is free; `lenS` gives each call's length (with its squelch). */
  take(t: number, lenS: (c: RadioCall) => number): RadioCall | null {
    if (t < this.busyUntil) return null;
    this.q = this.q.filter(w => w.call.isUrgent || t - w.at < 4);
    const w = this.q.shift();
    if (!w) return null;
    this.busyUntil = t + lenS(w.call) + 0.25;
    return w.call;
  }

  /** How many wait. */
  get size(): number { return this.q.length; }
}

/** Whether two speakers are the same voice. */
const sameSpeaker = (a: Speaker, b: Speaker) => a.kind === b.kind && (a.kind === 'fac' || (a as { asset: string }).asset === (b as { asset: string }).asset);
