/**
 * The chapter screen's camera views and the room's seats (a video game's map room, src/ui/table/tableShots.ts and
 * tableSeats.ts): the ease's ends, each view where it stands, the battle's camera carried onto the table, and the
 * seats open, locked and to come.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import type { ChapterModel } from '../src/game/outerModel';
import type { Chapter } from '../src/rules/chapter';
import { TABLE, type TableScene } from '../src/ui/table/tableScene';
import { seatsOf } from '../src/ui/table/tableSeats';
import { BATTLE_FOV, ease, onTable, overview, roomShot, seatShot } from '../src/ui/table/tableShots';

/** A room whose seats stand 5 m apart. */
const room = { x: (k: number) => 5 * k };

describe('the camera views', () => {
  it('eases from 0 to 1, held outside, half way at the middle', () => {
    expect(ease(-1)).toBe(0);
    expect(ease(0)).toBe(0);
    expect(ease(0.5)).toBeCloseTo(0.5, 12);
    expect(ease(1)).toBe(1);
    expect(ease(2)).toBe(1);
    expect(ease(0.25)).toBeLessThan(0.25);
  });
  it('looks over the whole table, standing back on a narrow screen', () => {
    const wide = overview(16 / 9, 2), narrow = overview(1, 2), home = overview(16 / 9, 0);
    expect(wide.look.y).toBeCloseTo(TABLE.top, 12);
    expect(wide.pos.x - home.pos.x).toBeCloseTo(2, 12);
    expect(wide.look.x).toBeCloseTo(wide.pos.x, 12);
    expect(wide.fov).toBe(40);
    expect(narrow.pos.z).toBeGreaterThan(wide.pos.z);
    expect(narrow.pos.y).toBeGreaterThan(wide.pos.y);
  });
  it('looks down the row from above its first seat, and at one seat, nearer for the push-in', () => {
    const r = roomShot(room, 4, 16 / 9);
    expect(r.look.x).toBeCloseTo(7.5, 12);
    expect(r.look.y).toBe(TABLE.top);
    expect(r.pos.x).toBeLessThan(0);
    expect(r.fov).toBe(46);
    const far = seatShot(room, 2), near = seatShot(room, 2, true);
    expect(far.look.x).toBe(10);
    expect(near.look.x).toBe(10);
    expect(near.pos.z).toBeLessThan(far.pos.z);
  });
  it('carries the battle\'s camera onto the table at its field of view', () => {
    // (A flat relief at 1/1000 scale, its world the same frame.)
    const relief = { scale: 1e-3, at: (x: number, y: number, h: number) => new THREE.Vector3(x * 1e-3, h, y * 1e-3) };
    const s = { relief, world: (v: THREE.Vector3) => v.clone() } as unknown as TableScene;
    const shot = onTable(s, { at: { x: 1000, y: 2000 }, az: 0, el: Math.PI / 6, dist: 1000 }, 1);
    expect(shot.fov).toBe(BATTLE_FOV);
    expect(shot.look.toArray()).toEqual([1, 0, 2]);
    expect(shot.pos.y).toBeCloseTo(0.5, 12);
    expect(shot.pos.z).toBeCloseTo(2 - Math.cos(Math.PI / 6), 12);
  });
});

describe('the room\'s seats', () => {
  const chapter = (id: string, name?: string): Chapter => ({ id, ...(name ? { name } : {}), area: 'a', patch: 'p', missions: [], pay: { win: 0, star: 0, killShare: 0, unspentShare: 0 } });
  const model = (id: string, next: ChapterModel['next']) => ({ id, name: id.toUpperCase(), next }) as ChapterModel;
  it('opens the first, locks the next until its stars are got, and adds the chapters to come', () => {
    const chapters = [chapter('one'), chapter('two', 'TWO BAY'), chapter('three')];
    const seats = seatsOf(chapters, { one: model('one', { stars: 9, need: 9, isOpen: true, name: 'NEXT' }), two: model('two', { stars: 2, need: 9, isOpen: false, name: 'NEXT' }) });
    expect(seats.map(q => [q.n, q.state])).toEqual([[1, 'open'], [2, 'open'], [3, 'locked'], [4, 'coming'], [5, 'coming']]);
    expect(seats[1]).toMatchObject({ name: 'TWO', stars: 9, need: 9 });
    expect(seats[2]).toMatchObject({ name: 'THREE', stars: 2, need: 9 });
    expect(seats[0]!.stars).toBeUndefined();
    expect(seats[3]!.name).toBe('');
  });
});
