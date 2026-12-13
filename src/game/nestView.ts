/**
 * The enemy's nests as the picture draws them (a video game; src/render/units/nestKits.ts), from the rules' own state:
 * each BMP-2's squad in its building (src/rules/dismount.ts), with where its carrier is now.
 *
 * @module
 */
import { vehiclePlace } from '../rules/vehicles';
import type { Balance } from '../rules/spec';
import type { Battle } from '../rules/state';
import { boxOf } from '../render/marks/markLayer';
import type { NestPose } from '../contract/snapshot';

/** A building's outline (x, y pairs, m) and height, m, by its index (the view's footprint). */
type Footprint = (k: number) => { ring: Float32Array; height: number } | null;

/** The enemy's nests of battle `s` for the picture: each with its house's box, ground and roof, and where its carrier
 * is now (its id the nest's less `-n<k>`), for the picture's run in to the door. */
export function nestsOf(s: Battle, b: Balance, footprint: Footprint, heightAt: (x: number, y: number) => number): NestPose[] {
  return s.vehicles.flatMap(v => {
    const sp = v.at && v.spot && v.hp > 0 ? b.spots?.find(q => q.id === v.spot) : undefined, f = sp?.building !== undefined ? footprint(sp.building) : null;
    if (!sp || !f || sp.kind !== 'building') return [];
    const ground = heightAt(sp.x, sp.y), carrier = s.vehicles.find(c => c.id === v.id.replace(/-n\d+$/, '')), from = carrier ? vehiclePlace(s, carrier) : null;
    return [{ id: v.id, box: boxOf(f.ring), ground, roof: ground + f.height, from: from ? { x: from.x, y: from.y } : null }];
  });
}
