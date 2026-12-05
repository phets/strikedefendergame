/**
 * @module
 * Which fires the fire lights light (a video game's effect budget): a fixed pool of point lights, handed to the
 * nearest fires. A light hands over by fading out at its old fire, then in at the new one, so no wall pops lit or
 * dark; a light keeps its fire until another stands clearly nearer, so two fires at about the same distance never
 * trade it back and forth.
 */

/** A fire the lights may light: where it stands (m) and how far from the camera. */
export interface LitFire { readonly x: number; readonly y: number; readonly dist: number }

/** How long a light takes to fade out or in, s, and how much nearer (a share of the lit fire's distance) another
 * fire must stand to take its light. */
export const HAND_OVER = { fade: 0.4, nearer: 0.8 } as const;

/** One light of the pool: the fire it is on (its place, matched each frame within `SAME_M`) and its fade, 0–1. */
export interface LightSlot { x: number; y: number; isOn: boolean; weight: number }

/** How far a fire may move between frames and still be the same fire, m (a burning vehicle's deck still driving). */
const SAME_M = 6;

/** A pool of `count` lights, none on a fire yet. */
export function newLightSlots(count: number): LightSlot[] {
  return Array.from({ length: count }, () => ({ x: 0, y: 0, isOn: false, weight: 0 }));
}

/** The fire in `fires` that `slot` stands on (the nearest to its place, within SAME_M: two wrecks side by side stay
 * two fires), or −1. */
function fireOf(slot: LightSlot, fires: readonly LitFire[]): number {
  if (!slot.isOn) return -1;
  let best = -1, bestM = SAME_M;
  for (let i = 0; i < fires.length; i++) {
    const m = Math.abs(fires[i]!.x - slot.x) + Math.abs(fires[i]!.y - slot.y);
    if (m < bestM) { best = i; bestM = m; }
  }
  return best;
}

/**
 * Moves the pool on by `dt` s: the first `lit` slots follow the nearest fires of `fires` (sorted nearest first), the
 * rest fade out. Writes into `onFire` each slot's fire (an index into `fires`, or −1); each slot's `weight` is its
 * light's share, 0–1.
 */
export function handLights(slots: LightSlot[], fires: readonly LitFire[], lit: number, dt: number, onFire: Int32Array): void {
  const step = dt / HAND_OVER.fade;
  for (let k = 0; k < slots.length; k++) onFire[k] = fireOf(slots[k]!, fires);
  for (let k = 0; k < slots.length; k++) {
    const slot = slots[k]!, i = onFire[k]!;
    const isWanted = k < lit && i >= 0 && !hasNearerFree(i, fires, lit, onFire);
    slot.weight = isWanted ? Math.min(1, slot.weight + step) : Math.max(0, slot.weight - step);
    if (slot.weight > 0 || k >= lit) { if (slot.weight === 0) { slot.isOn = false; onFire[k] = -1; } else if (i >= 0) { slot.x = fires[i]!.x; slot.y = fires[i]!.y; } continue; }
    // Dark: free to move to the nearest fire no light is on.
    const free = nearestFree(fires, lit, onFire);
    slot.isOn = free >= 0;
    onFire[k] = free;
    if (free >= 0) { slot.x = fires[free]!.x; slot.y = fires[free]!.y; }
  }
}

/** Whether one of the nearest `lit` fires has no light and stands clearly nearer than fire `i`. */
function hasNearerFree(i: number, fires: readonly LitFire[], lit: number, onFire: Int32Array): boolean {
  const free = nearestFree(fires, lit, onFire);
  return free >= 0 && fires[free]!.dist < fires[i]!.dist * HAND_OVER.nearer;
}

/** The nearest of the first `lit` fires that no light is on, or −1. */
function nearestFree(fires: readonly LitFire[], lit: number, onFire: Int32Array): number {
  for (let i = 0; i < Math.min(lit, fires.length); i++) if (!onFire.includes(i)) return i;
  return -1;
}
