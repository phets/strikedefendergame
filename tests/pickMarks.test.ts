/**
 * The video game's tests: a picked-target weapon's bullseyes (src/rules/refusal.ts picksVehicle and pickableVehicles,
 * src/game/aimView.ts pickUnitsOf, src/ui/pickMarks.ts): which weapons pick a unit, which units each can pick now,
 * and a bullseye on the ground under each, following it as it drives.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { withCover } from '../src/rules/cover';
import { pickableVehicles, picksVehicle } from '../src/rules/refusal';
import { typeOf, vehiclePlace } from '../src/rules/vehicles';
import { pickUnitsOf } from '../src/game/aimView';
import { bullseyePx } from '../src/ui/columnMarks';
import { mountPickMarks } from '../src/ui/pickMarks';
import { runFor } from './support/battle';
import { AIM_BLACK_INK, MAP_MPP } from '../src/render/marks/projector';
import { markRecorder } from './support/markRecorder';

const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 1e9, drain: 1 }, entries: [[3000, 0]] };
const route = routeOf([[3000, 0], [1500, 300], [0, 0]]);
const weaponOf = (id: string) => B.assets.find(a => a.id === id)!.weapon;
/** A battle with its first column 20 s down the road. */
function battle(b: Balance = B, r = route) { const s = newBattle([r], b, 1); runFor(s, b, b.column.firstAt + 20); return s; }
const running = (s: ReturnType<typeof battle>) => s.vehicles.filter(v => v.hp > 0 && v.along >= 0);

describe('the weapons that pick a unit', () => {
  it('are the guided ones and any point weapon, read from the rules, not the names', () => {
    const picking = B.assets.filter(a => picksVehicle(a.weapon)).map(a => a.id);
    expect(picking).toEqual(B.assets.filter(a => !!a.weapon.guided || a.weapon.pattern.shape === 'point').map(a => a.id));
    expect(picking).toEqual(expect.arrayContaining(['viper', 'weasel']));
    expect(picking).not.toContain('hog');
    expect(picksVehicle({ ...weaponOf('hog'), pattern: { ...weaponOf('hog').pattern, shape: 'point' } })).toBe(true);
  });
});

describe('the units a weapon can pick', () => {
  it('every running unit for the VIPER, only the anti-aircraft for the WEASEL, none for a pattern weapon', () => {
    const s = battle(), all = running(s), aa = all.filter(v => !!typeOf(B, v).aa);
    expect(aa.length).toBeGreaterThan(0);
    expect(aa.length).toBeLessThan(all.length);
    expect(pickableVehicles(s, weaponOf('viper'))).toEqual(all);
    expect(pickableVehicles(s, weaponOf('weasel'))).toEqual(aa);
    expect(pickableVehicles(s, weaponOf('hog'))).toEqual([]);
  });

  it('none under forest or in smoke: a press there is refused', () => {
    // (The wood over the column's middle: its head in the open, its tail under trees.)
    const s0 = battle(), xs = running(s0).map(v => vehiclePlace(s0, v).x), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const covered = { ...B, column: { ...B.column, cover: true } }, s = battle(covered, withCover(route, x => x > mid));
    const open = pickableVehicles(s, weaponOf('viper'));
    expect(open.length).toBeGreaterThan(0);
    expect(open.length).toBeLessThan(running(s).length);
    const s2 = battle(), first = running(s2)[0]!, p = vehiclePlace(s2, first);
    s2.smokes = [{ x: p.x, y: p.y, radius: 1, t: s2.time, until: s2.time + 60 }];
    expect(pickableVehicles(s2, weaponOf('viper'))).not.toContain(first);
  });

  it('each where it is now, following it as it drives, with its kind of threat', () => {
    const s = battle(), w = weaponOf('viper'), before = pickUnitsOf(s, B, w);
    expect(before.map(u => u.at)).toEqual(running(s).map(v => { const p = vehiclePlace(s, v); return { x: p.x, y: p.y }; }));
    expect(before.map(u => [u.id, u.heading])).toEqual(running(s).map(v => [v.id, vehiclePlace(s, v).heading]));
    expect(new Set(before.map(u => u.kind))).toContain(null);
    runFor(s, B, 5);
    const after = pickUnitsOf(s, B, w);
    expect(Math.hypot(after[0]!.at.x - before[0]!.at.x, after[0]!.at.y - before[0]!.at.y)).toBeGreaterThan(1);
    expect(pickUnitsOf(s, B, weaponOf('weasel')).every(u => u.kind !== null)).toBe(true);
  });
});

describe('the bullseyes', () => {
  const view = { project: (p: { x: number; y: number; z: number }) => ({ x: 640 + (p.x - 2400), y: 360 - (p.y - 100), isVisible: Math.abs(p.x - 2400) < 640 }), heightAt: () => 0, metresPerPx: () => 1, view: () => ({ w: 1280, h: 720 }) };
  const inks = { enemy: '245,85,60', gun: '255,170,40', missile: '190,110,255', side: '124,236,62', front: '170,174,180' };

  it('one black circle on each unit on the screen, centred on it, a ghost\'s width, no line (the circle on the unit)', () => {
    const r = markRecorder();
    const units = [{ id: 'a', at: { x: 2400, y: 100 }, heading: 0, kind: null }, { id: 'b', at: { x: 2450, y: 90 }, heading: 0, kind: 'gun' as const }, { id: 'c', at: { x: 9000, y: 0 }, heading: 0, kind: 'missile' as const }].map(u => ({ ...u, then: u.at }));
    mountPickMarks(r.layer, view, units, inks);
    // (The third off the screen: none.)
    const arcs = r.drawn.filter(d => d.kind === 'arc');
    expect(arcs).toHaveLength(2);
    expect(r.drawn.filter(d => d.kind !== 'arc')).toEqual([]);
    expect(arcs[0]!.args[0]).toEqual(units[0]!.at);
    expect(arcs[1]!.args[0]).toEqual(units[1]!.at);
    // (Held to the map: its px at play distance, MAP_MPP a px.)
    expect(arcs[0]!.args[1]).toBeCloseTo((bullseyePx(720) / 2) * MAP_MPP, 6);
    expect(arcs.every(d => d.ink.rgb === AIM_BLACK_INK && d.ink.pen)).toBe(true);
  });

  it('a moving unit\'s circle ahead of it, joined by a dashed line from the unit to the circle\'s edge', () => {
    const r = markRecorder(), u = { id: 'a', at: { x: 2400, y: 100 }, then: { x: 2400, y: 160 }, heading: 0, kind: null };
    mountPickMarks(r.layer, view, [u], inks);
    const [line] = r.drawn.filter(d => d.kind === 'segment'), [ring] = r.drawn.filter(d => d.kind === 'arc');
    expect(ring!.args[0]).toEqual(u.then);
    expect(line!.ink.dash).toBeDefined();
    expect(line!.args[0]).toEqual(u.at);
    expect((line!.args[1] as { y: number }).y).toBeCloseTo(160 - (bullseyePx(720) / 2) * MAP_MPP, 6);
  });
});
