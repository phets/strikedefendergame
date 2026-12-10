/**
 * The video game's tests: the front drawn by its units' zones (src/ui/frontZones.ts): a circle grows as a unit
 * arrives and shrinks away when it is knocked out, the frame's circles as the shader reads them, and the land's
 * mask (nothing over open water or off the map).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { LAND } from '../src/area/area';
import { ZONES } from '../src/render/marks/frontZones';
import { landMask, shareNext, zoneKeeper, type ZoneUnit } from '../src/ui/frontZones';

const unit = (id: string, side: 0 | 1, x: number, isAlive = true): ZoneUnit => ({ id, side, x, y: 0, isAlive });
const radiusOf = (k: number): number => (ZONES.units.image.data as Float32Array)[k * 4 + 2]!;

describe('the front zones', () => {
  it('starts everyone whole, grows an arrival and shrinks a wreck away', () => {
    expect(shareNext(undefined, true, 0)).toBe(1);
    expect(shareNext(undefined, true, 0.25)).toBe(0.25);
    expect(shareNext(0.9, true, 0.25)).toBe(1);
    expect(shareNext(1, false, 0.25)).toBe(0.75);
    expect(shareNext(0.1, false, 0.25)).toBe(0);
  });

  it('writes each live unit its circle: whole on the first frame, eased for one that arrives or is lost', () => {
    const zones = zoneKeeper(null);
    zones.draw([unit('a', 0, 0), unit('b', 1, 300)], 10, 140);
    expect(ZONES.u.count.value).toBe(2);
    expect([radiusOf(0), radiusOf(1)]).toEqual([140, 140]);
    expect((ZONES.units.image.data as Float32Array)[7]).toBe(1);
    // (c arrives, b is knocked out: half the easing time later, each half way, smoothed.)
    zones.draw([unit('a', 0, 0), unit('b', 1, 300, false), unit('c', 0, 100)], 10.6, 140);
    expect(ZONES.u.count.value).toBe(3);
    expect(radiusOf(1)).toBeCloseTo(70, 5);
    expect(radiusOf(2)).toBeCloseTo(70, 5);
    zones.draw([unit('a', 0, 0), unit('b', 1, 300, false), unit('c', 0, 100)], 12, 140);
    expect(ZONES.u.count.value).toBe(2);
    expect(radiusOf(1)).toBe(140);
    // (The box round the circles: the pixels outside it are never looped over.)
    expect(ZONES.u.box.value.x).toBe(-145);
    expect(ZONES.u.box.value.z).toBe(245);
  });

  it('draws none with no unit, and none in a battle without a front', () => {
    const zones = zoneKeeper(null);
    zones.draw([], 0, 140);
    expect(ZONES.u.on.value).toBe(0);
    zones.draw([unit('a', 0, 0)], 1, 140);
    expect(ZONES.u.on.value).toBe(1);
    zoneKeeper(null);
    expect(ZONES.u.on.value).toBe(0);
  });

  it('masks open water and the ground off the map', () => {
    const classAt = (x: number): number | null => (x < 100 ? LAND.sea : x < 200 ? LAND.farm : x < 300 ? LAND.pond : LAND.forest);
    const mask = landMask({ classAt, extent: { x0: 0, y0: 0, x1: 320, y1: 400 }, box: { x0: 0, y0: 0, size: 400 } }, 4);
    expect([...mask.slice(0, 4)]).toEqual([0, 255, 0, 0]);
  });
});
