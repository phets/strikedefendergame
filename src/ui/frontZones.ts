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

/** The zones' numbers: the times a circle grows or shrinks and a unit's flow eases over, s; how long ago the wake's
 * places are, s. */
const ZONE = { ease: 1.2, flowEase: 0.9, then: 15 } as const;

/** The movement's cues by their name (the page hook's `cue`; the shader's number). */
const CUES: Record<string, number> = { pulse: 1, pressure: 2, wake: 3, creep: 4 };

/** A unit as the zones read it: whose it is, where it is, m, and whether it still fights. */
interface ZoneUnit { id: string; side: 0 | 1; x: number; y: number; isAlive: boolean;
  /** Its stretch's flow (1 we advance, -1 we are pushed back; 0 standing or on its road). */
  flow: number }

/** The battle's units on the map: our tanks (on the line or on their road), the enemy's vehicles (in their line or
 * on their road). */
export function zoneUnitsOf(s: Battle): ZoneUnit[] {
  const ours = (s.front?.ours ?? []).filter(q => q.along === undefined || q.along >= 0).map(q => ({ id: q.id, side: 0 as const, x: q.x, y: q.y, isAlive: q.hp > 0, flow: q.along === undefined ? s.front?.flow[q.stretch] ?? 0 : 0 }));
  const theirs = s.vehicles.filter(v => v.at || v.along > 0).map(v => { const p = v.at ?? vehiclePlace(s, v); return { id: v.id, side: 1 as const, x: p.x, y: p.y, isAlive: v.hp > 0, flow: v.at && v.stretch !== undefined ? s.front?.flow[v.stretch] ?? 0 : 0 }; });
  return [...ours, ...theirs];
}

/** The zones' keeper for one battle: `draw(units, time, radius)` writes the frame's circles (`time` the battle's,
 * s; `radius` a unit's, m); `off()` draws none. */
export function zoneKeeper() {
  /** Each unit's circle as shown: where it is (a knocked-out one's stays), its share of the radius, 0 to 1. */
  const shown = new Map<string, { side: 0 | 1; x: number; y: number; share: number; flow: number; kept: { t: number; x: number; y: number; share: number }[] }>();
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
        const near = step === 0 ? 0 : 1 - Math.exp((-step * ZONE.ease) / ZONE.flowEase);
        shown.set(q.id, { side: q.side, x: q.x, y: q.y, share: Math.min(1, (was?.share ?? (step === 0 ? 1 : 0)) + step), flow: was ? was.flow + (q.flow - was.flow) * near : q.flow, kept: was?.kept ?? [] });
      }
      for (const [id, c] of shown) if (!live.has(id)) { c.share -= step; if (c.share <= 0) shown.delete(id); }
      // (Each circle kept once a second of the battle's time: where it was ZONE.then s ago.)
      for (const c of shown.values()) { const last = c.kept[c.kept.length - 1]; if (!last || time - last.t >= 1) { c.kept.push({ t: time, x: c.x, y: c.y, share: c.share }); if (c.kept.length > ZONE.then + 2) c.kept.shift(); } }
      let n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of shown.values()) {
        if (n >= ZONE_UNITS) break;
        // (Eased: slow at both ends.)
        const r = radius * c.share * c.share * (3 - 2 * c.share);
        data[n * 4] = c.x; data[n * 4 + 1] = c.y; data[n * 4 + 2] = r; data[n * 4 + 3] = c.side;
        x0 = Math.min(x0, c.x - r); y0 = Math.min(y0, c.y - r); x1 = Math.max(x1, c.x + r); y1 = Math.max(y1, c.y + r);
        let then = c.kept[0]!;
        for (const k of c.kept) if (k.t <= time - ZONE.then) then = k;
        const row = (ZONE_UNITS + n) * 4;
        data[row] = c.flow; data[row + 1] = then.x; data[row + 2] = then.y; data[row + 3] = radius * then.share * then.share * (3 - 2 * then.share);
        n++;
      }
      ZONES.units.needsUpdate = true;
      u.on.value = n ? 1 : 0; u.count.value = n; u.box.value.set(x0 - 5, y0 - 5, x1 + 5, y1 + 5); u.fill.value = hook.fill ?? 1;
      u.cue.value = CUES[hook.cue ?? ''] ?? 0; u.time.value = hook.clock ?? performance.now() / 1000;
    },
  };
}
