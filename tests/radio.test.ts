import { describe, expect, it } from 'vitest';
import { RadioCalls, RadioQueue, SPLASH_S, type RadioCall } from '../src/audio/radioCalls';
import { callLength } from '../src/audio/radio';
import { dangerOf } from '../src/audio/music';
import { clickOf } from '../src/audio/clicks';
import type { HudModel } from '../src/game/hudModel';

type St = { kind: string; inS?: number };
/** A HUD: the Hog (an aircraft, `hp` left) and the heavy battery, in states `hog` and `arty`, at wave `wave`. */
const hud = (hog: St, arty: St, hp = 10, wave = 0) => ({
  wave, next: { at: { x: 0, y: 0 }, inS: wave ? 8 : 30, mix: [] },
  assets: [
    { spec: { id: 'hog', model: 'a10' }, state: hog, hp: { now: hp, max: 10 } },
    { spec: { id: 'heavy' }, state: arty, hp: null },
  ],
}) as unknown as HudModel;
const R: St = { kind: 'ready' }, IN = (inS: number): St => ({ kind: 'inbound', inS }), REARM: St = { kind: 'rearming', inS: 30 }, DOWN: St = { kind: 'down' };

describe('radio: the calls a frame gives', () => {
  it('checks in and is acknowledged, calls off target, taking fire and lost', () => {
    const r = new RadioCalls(), said = (h: HudModel) => r.next(h).map(c => `${c.speaker.kind}:${c.kind}`);
    expect(said(hud(R, R))).toEqual(['fac:onStation']);
    expect(said(hud(IN(9), R))).toEqual(['pilot:checkIn', 'fac:ack']);
    expect(said(hud(IN(8), R, 7))).toEqual(['pilot:takingFire']);
    expect(said(hud(REARM, R, 7))).toEqual(['pilot:offTarget']);
    expect(said(hud(DOWN, R, 0))).toEqual(['fac:lost']);
  });

  it('has a battery call shot when it fires and splash just before its rounds land; the controller warns of a wave before it comes', () => {
    const r = new RadioCalls(), said = (h: HudModel) => r.next(h).map(c => c.kind);
    said(hud(R, R));
    expect(said(hud(R, IN(20)))).toEqual(['shot']);
    expect(said(hud(R, IN(SPLASH_S + 0.1)))).toEqual([]);
    expect(said(hud(R, IN(SPLASH_S - 0.1)))).toEqual(['splash']);
    expect(said(hud(R, REARM, 10, 1))).toEqual(['wave']);
  });
});

describe('radio: one call on the air at a time', () => {
  const call = (kind: RadioCall['kind'], isUrgent = false): RadioCall => ({ kind, speaker: { kind: 'fac' }, isUrgent });
  it('waits for the air to be free, puts an urgent call first, and drops a stale routine one', () => {
    const q = new RadioQueue(), len = () => 2;
    q.add([call('ack'), call('wave'), call('lost', true)], 0);
    expect(q.take(0, len)?.kind).toBe('lost');
    expect(q.take(1, len)).toBeNull();
    expect(q.take(2.3, len)?.kind).toBe('ack');
    expect(q.take(10, len)).toBeNull();
    expect(q.size).toBe(0);
  });

  it('keeps each call short', () => {
    for (const k of ['checkIn', 'ack', 'offTarget', 'takingFire', 'lost', 'shot', 'splash', 'wave'] as const) expect(callLength(call(k))).toBeLessThan(2);
  });
});

describe('music: the danger it builds with', () => {
  it('is calm with nobody running, and rises with the enemy, its nearness and the hold lost', () => {
    expect(dangerOf({ running: 0, nearestM: Infinity, hold: 1 })).toBe(0);
    const far = dangerOf({ running: 10, nearestM: 2500, hold: 1 }), near = dangerOf({ running: 10, nearestM: 300, hold: 1 });
    expect(near).toBeGreaterThan(far);
    expect(dangerOf({ running: 10, nearestM: 300, hold: 0.3 })).toBeGreaterThan(0.9);
  });
});

describe('audio: the panels clicks', () => {
  /** A stand-in element inside the given parents (by selector), dimmed or disabled. */
  const el = (inside: string, o: { cls?: string; disabled?: boolean; sound?: string } = {}) => ({
    closest: (sel: string) => {
      if (sel === '[data-sound]') return o.sound ? { dataset: { sound: o.sound }, disabled: !!o.disabled } : null;
      return sel.split(',').map(q => q.trim()).includes(inside) ? { classList: { contains: (c: string) => c === o.cls }, disabled: !!o.disabled } : null;
    },
  }) as unknown as Element;
  it('latches a card, presses a purchase, buzzes one the money does not cover, and clicks a screen tile', () => {
    expect(clickOf(el('.assets .slab'))).toBe('card');
    expect(clickOf(el('.economy .item'))).toBe('buy');
    expect(clickOf(el('.economy .item', { cls: 'dim' }))).toBe('refused');
    expect(clickOf(el('.tray .item'))).toBe('buy');
    expect(clickOf(el('.tray .item', { cls: 'short' }))).toBe('refused');
    expect(clickOf(el('.tray .item', { cls: 'full' }))).toBe('refused');
    expect(clickOf(el('.request'))).toBe('tile');
    expect(clickOf(el('x', { sound: 'card' }))).toBe('card');
    expect(clickOf(el('x', { sound: 'buy', disabled: true }))).toBe('refused');
    expect(clickOf(el('.outer .tile'))).toBe('tile');
    expect(clickOf(el('.outer .tile', { disabled: true }))).toBe('refused');
    expect(clickOf(el('canvas'))).toBeNull();
  });
});
