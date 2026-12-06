/**
 * The paratroopers as the picture draws them (a video game; src/render/units/paraDrop.ts), from the rules' own state:
 * each drop's teams under their canopies, from where the C-130 lets each go (where its pass crosses the team's aim) to
 * its planned house's roof, landing when the strike lands; the chutes of the teams lost; the houses held.
 *
 * @module
 */
import { vehiclePlace } from '../rules/vehicles';
import type { Balance } from '../rules/spec';
import type { Battle } from '../rules/state';
import { flightAt, flightHeight } from '../rules/air';
import { boxOf } from '../render/marks/markLayer';
import type { ClothPose, DropPose, HeldPose, NestPose } from '../contract/snapshot';

/** The C-130's ramp from its middle, m (the drawn aircraft, 1.5 × its 29.8 m, so half its length back), and how far
 * under its middle a team leaves it. */
const RAMP = { back: 20, under: 3 } as const;

/** A building's outline (x, y pairs, m) and height, m, by its index (the view's footprint). */
type Footprint = (k: number) => { ring: Float32Array; height: number } | null;

/** The paratroopers of battle `s` for the picture: the teams in the air, the chutes on the ground, the houses held. */
export function paraOf(s: Battle, b: Balance, footprint: Footprint, heightAt: (x: number, y: number) => number): { drops: DropPose[]; cloths: ClothPose[]; held: HeldPose[]; nests: NestPose[] } {
  const roofOf = (id: string) => {
    const sp = b.spots?.find(q => q.id === id), f = sp?.building !== undefined ? footprint(sp.building) : null;
    return sp ? { sp, f, ground: heightAt(sp.x, sp.y) } : null;
  };
  const drops: DropPose[] = [];
  for (const k of s.strikes) {
    const w = (s.fleet.find(a => a.id === k.asset) ?? s.cfg.assets.find(a => k.asset.startsWith(a.id)))?.weapon, f = k.flight ? s.flights.find(q => q.id === k.flight) : undefined;
    if (!w?.drop || !f || !k.houses) continue;
    const dir = { x: Math.sin(k.laid.heading), y: Math.cos(k.laid.heading) };
    k.aims.forEach((aim, i) => {
      const house = roofOf(k.houses![i] ?? '');
      if (!house) return;
      // (Let go where the pass crosses the team's aim: the release's time plus its way along the line.)
      const along = Math.max(0, (aim.x - k.laid.start.x) * dir.x + (aim.y - k.laid.start.y) * dir.y), t0 = Math.min(k.at - 2, f.releaseAt + along / Math.max(1, f.speed));
      // (Out of its ramp: RAMP m behind its middle along its heading, a little under it.)
      const p = flightAt(f, t0), back = { x: p.x - Math.sin(f.heading) * RAMP.back, y: p.y - Math.cos(f.heading) * RAMP.back };
      const from = { x: back.x, y: back.y, z: heightAt(p.x, p.y) + flightHeight(f, t0) - RAMP.under };
      drops.push({ id: `${k.id}-${i}`, from, to: { x: house.sp.x, y: house.sp.y, z: house.ground + (house.f?.height ?? 6) }, t0, t1: k.at, side: i % 2 ? -1 : 1 });
    });
  }
  const cloths: ClothPose[] = (s.chutes ?? []).map((c, i) => ({ id: `chute${i}`, x: c.x, y: c.y, z: heightAt(c.x, c.y), heading: ((i * 2.399) % (2 * Math.PI)), kind: i % 3 }));
  const held: HeldPose[] = s.units.flatMap(u => {
    const h = u.hp > 0 ? roofOf(u.spot) : null;
    return h?.f && h.sp.kind === 'building' ? [{ id: u.id, box: boxOf(h.f.ring), ground: h.ground, roof: h.ground + h.f.height }] : [];
  });
  // The enemy's nests (src/rules/dismount.ts: a BMP-2's squad in a building), each with where its carrier is now (its id
  // the nest's less `-n<k>`), for the picture's run in to the door.
  const nests: NestPose[] = s.vehicles.flatMap(v => {
    const h = v.at && v.spot && v.hp > 0 ? roofOf(v.spot) : null;
    if (!h?.f || h.sp.kind !== 'building') return [];
    const carrier = s.vehicles.find(c => c.id === v.id.replace(/-n\d+$/, '')), from = carrier ? vehiclePlace(s, carrier) : null;
    return [{ id: v.id, box: boxOf(h.f.ring), ground: h.ground, roof: h.ground + h.f.height, from: from ? { x: from.x, y: from.y } : null }];
  });
  return { drops, cloths, held, nests };
}
