/**
 * The front as the units draw it: each frame's units for the zones' shader (in the strike video game; a MOCK-UP,
 * `?frontlook=u`; src/render/marks/frontZones.ts draws them). Every live unit of the two sides on the map, on its
 * line or still on its road, holds a circle; a unit that arrives has its circle grow, one knocked out has it shrink
 * away where it stood, each over `ZONE.ease` s of the battle's time, so the outlines never jump.
 *
 * It draws the rules' state and decides nothing (docs/HOUSE-RULES.md 1).
 *
 * @module
 */
import type { Battle } from '../rules/state';
import { vehiclePlace } from '../rules/vehicles';
import { ZONES, ZONE_UNITS } from '../render/marks/frontZones';
import { frontLookHook } from './frontLook';

/** The zones' numbers: the time a circle grows or shrinks over, s. */
const ZONE = { ease: 1.2 } as const;

/** A unit as the zones read it: whose it is, where it is, m, and whether it still fights. */
interface ZoneUnit { id: string; side: 0 | 1; x: number; y: number; isAlive: boolean }

/** The battle's units on the map: our tanks (on the line or on their road), the enemy's vehicles (in their line or
 * on their road). */
export function zoneUnitsOf(s: Battle): ZoneUnit[] {
  const ours = (s.front?.ours ?? []).filter(q => q.along === undefined || q.along >= 0).map(q => ({ id: q.id, side: 0 as const, x: q.x, y: q.y, isAlive: q.hp > 0 }));
  const theirs = s.vehicles.filter(v => v.at || v.along > 0).map(v => { const p = v.at ?? vehiclePlace(s, v); return { id: v.id, side: 1 as const, x: p.x, y: p.y, isAlive: v.hp > 0 }; });
  return [...ours, ...theirs];
}

/** The zones' keeper for one battle: `draw(units, time, radius)` writes the frame's circles (`time` the battle's,
 * s; `radius` a unit's, m); `off()` draws none. */
export function zoneKeeper() {
  /** Each unit's circle as shown: where it is (a knocked-out one's stays), its share of the radius, 0 to 1. */
  const shown = new Map<string, { side: 0 | 1; x: number; y: number; share: number }>();
  let at = -1;
  const data = ZONES.units.image.data as Float32Array, u = ZONES.u;
  return {
    off(): void { u.on.value = 0; },
    draw(units: readonly ZoneUnit[], time: number, radius: number): void {
      const hook = frontLookHook(), step = at < 0 ? 0 : Math.max(0, time - at) / ZONE.ease;
      at = time;
      const live = new Set<string>();
      for (const q of units) {
        if (!q.isAlive) continue;
        live.add(q.id);
        const was = shown.get(q.id);
        // (The battle's first frame: everyone there already has its whole circle.)
        shown.set(q.id, { side: q.side, x: q.x, y: q.y, share: Math.min(1, (was?.share ?? (step === 0 ? 1 : 0)) + step) });
      }
      for (const [id, c] of shown) if (!live.has(id)) { c.share -= step; if (c.share <= 0) shown.delete(id); }
      let n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of shown.values()) {
        if (n >= ZONE_UNITS) break;
        // (Eased: slow at both ends.)
        const r = radius * c.share * c.share * (3 - 2 * c.share);
        data[n * 4] = c.x; data[n * 4 + 1] = c.y; data[n * 4 + 2] = r; data[n * 4 + 3] = c.side;
        x0 = Math.min(x0, c.x - r); y0 = Math.min(y0, c.y - r); x1 = Math.max(x1, c.x + r); y1 = Math.max(y1, c.y + r);
        n++;
      }
      ZONES.units.needsUpdate = true;
      u.on.value = n ? 1 : 0; u.count.value = n; u.box.value.set(x0 - 5, y0 - 5, x1 + 5, y1 + 5); u.fill.value = hook.fill ?? 1;
    },
  };
}
