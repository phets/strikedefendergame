/**
 * The front as the units draw it: each frame's units for the zones' shader (in the strike video game; the owner's
 * sketches of 2026-12-10; src/render/marks/frontZones.ts draws them). Every live unit of the two sides on the map, on its
 * line or still on its road, holds a circle; a unit that arrives has its circle grow, one knocked out has it shrink
 * away where it stood, each over `ZONE.ease` s of the battle's time, so the outlines never jump. A vehicle that gave
 * up holds none. No zone is drawn over open water or off the map, nor past its unit's bank of a river the front
 * crosses (but over a bridge's deck: src/ui/zoneBanks.ts).
 *
 * It draws the rules' state and decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { Battle } from '../rules/state';
import { vehiclePlace } from '../rules/vehicles';
import { LAND } from '../area/area';
import { ZONES, ZONE_BANKS, ZONE_MASK, ZONE_UNITS, setBanks } from '../render/marks/frontZones';
import type { River } from '../area/area';
import type { Bridge } from '../rules/frontRiver';
import { bankField, pieceAt, type BankField } from './zoneBanks';

/** The zones' numbers: the time a circle grows or shrinks over, s. */
const ZONE = { ease: 1.2 } as const;

/** A unit as the zones read it: whose it is, where it is, m, and whether it still fights. */
export interface ZoneUnit { id: string; side: 0 | 1; x: number; y: number; isAlive: boolean }

/** The battle's units on the map: our tanks (on the line or on their road), the enemy's vehicles (in their line or
 * on their road). */
export function zoneUnitsOf(s: Battle): ZoneUnit[] {
  const ours = (s.front?.ours ?? []).filter(q => q.along === undefined || q.along >= 0).map(q => ({ id: q.id, side: 0 as const, x: q.x, y: q.y, isAlive: q.hp > 0 }));
  const theirs = s.vehicles.filter(v => v.at || v.along > 0).map(v => { const p = v.at ?? vehiclePlace(s, v); return { id: v.id, side: 1 as const, x: p.x, y: p.y, isAlive: v.hp > 0 }; });
  return [...ours, ...theirs];
}

/** The ground the zones are drawn on: its land classes, the map's extent, and the marks' box (x0, y0, size), m; and
 * where the front crosses water, the area's rivers, the bridges the rules found over them and the box round the
 * front's ground the banks are read over (src/ui/zoneBanks.ts). */
interface ZoneGround {
  classAt(x: number, y: number): number | null; extent: { x0: number; y0: number; x1: number; y1: number }; box: { x0: number; y0: number; size: number };
  river?: { rivers: readonly River[]; bridges: readonly Bridge[]; box: { x0: number; y0: number; size: number } };
}

/** The land's mask over the marks' box, as the shader reads it: 255 on land of the map, 0 on open water (sea, lake,
 * pond) and off the map. */
export function landMask(g: ZoneGround, side: number): Uint8Array {
  const mask = new Uint8Array(side * side), cell = g.box.size / side;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const x = g.box.x0 + (i + 0.5) * cell, y = g.box.y0 + (j + 0.5) * cell, land = x < g.extent.x0 || x > g.extent.x1 || y < g.extent.y0 || y > g.extent.y1 ? null : g.classAt(x, y);
    mask[j * side + i] = land === null || land === LAND.sea || land === LAND.lake || land === LAND.pond ? 0 : 255;
  }
  return mask;
}

/** The banks' grid for `ground` (null: no river near its front). */
function banksOf(ground: ZoneGround | null): BankField | null {
  const r = ground?.river, e = ground?.extent;
  if (!r || !e) return null;
  return bankField(r.rivers, r.bridges, r.box, (x, y) => x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1 && ground.classAt(x, y) !== null, ZONE_BANKS);
}

/** Each circle's share of its radius as time goes: `was` (undefined: a unit not seen before) moved on by `step`
 * (the time gone over ZONE.ease), up for a unit that fights, down for one that does not; the battle's first frame
 * (`step` 0, nothing seen before) starts everyone whole. */
export function shareNext(was: number | undefined, isAlive: boolean, step: number): number {
  if (!isAlive) return Math.max(0, (was ?? 0) - step);
  return Math.min(1, (was ?? (step === 0 ? 1 : 0)) + step);
}

/** The zones' keeper for one battle on `ground` (null: a battle without a front, nothing drawn), its banks' grid
 * `banks` where it was made ahead (src/game/layAhead.ts; undefined: made here):
 * `draw(units, time, radius)` writes the frame's circles (`time` the battle's, s; `radius` a unit's, m). */
export function zoneKeeper(ground: ZoneGround | null, banksAhead?: BankField | null) {
  /** Each unit's circle as shown: where it is (a knocked-out one's stays), its share of the radius, 0 to 1. */
  const shown = new Map<string, { side: 0 | 1; x: number; y: number; share: number }>();
  let at = -1;
  const data = ZONES.units.image.data as Float32Array, u = ZONES.u;
  u.on.value = 0;
  const banks = ground && banksAhead !== undefined ? banksAhead : banksOf(ground);
  setBanks(banks);
  if (ground) {
    (ZONES.mask.image.data as Uint8Array).set(landMask(ground, ZONE_MASK));
    ZONES.mask.needsUpdate = true;
    u.ground.value.set(ground.box.x0, ground.box.y0, ground.box.size);
  }
  return {
    draw(units: readonly ZoneUnit[], time: number, radius: number): void {
      const step = at < 0 ? 0 : Math.max(0, time - at) / ZONE.ease;
      at = time;
      const live = new Set<string>();
      for (const q of units) {
        if (!q.isAlive) continue;
        live.add(q.id);
        shown.set(q.id, { side: q.side, x: q.x, y: q.y, share: shareNext(shown.get(q.id)?.share, true, step) });
      }
      // (One knocked out: its circle shrinks away where it stood.)
      for (const [id, c] of shown) if (!live.has(id)) { c.share = shareNext(c.share, false, step); if (c.share <= 0) shown.delete(id); }
      let n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of shown.values()) {
        if (n >= ZONE_UNITS) break;
        // (Eased: slow at both ends.)
        const r = radius * c.share * c.share * (3 - 2 * c.share);
        data[n * 4] = c.x; data[n * 4 + 1] = c.y; data[n * 4 + 2] = r; data[n * 4 + 3] = c.side + 2 * (banks ? pieceAt(banks, c.x, c.y) : 0);
        x0 = Math.min(x0, c.x - r); y0 = Math.min(y0, c.y - r); x1 = Math.max(x1, c.x + r); y1 = Math.max(y1, c.y + r);
        n++;
      }
      ZONES.units.needsUpdate = true;
      u.on.value = n ? 1 : 0; u.count.value = n; u.box.value.set(x0 - 5, y0 - 5, x1 + 5, y1 + 5);
    },
  };
}
