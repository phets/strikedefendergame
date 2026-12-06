/**
 * The map room's shadow lamp (a video game's chapter screen): the one light that casts shadows, moved over the seat in
 * focus in place of that seat's own lamp (the same light), and handed over between seats with the shadows faded out on
 * the table left and in on the next.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import { ROOM_LAMP } from './roomLights';
import { CEILING_M } from './roomShell';
import type { Built } from './roomSeat';

/** How long the shadows fade out on the table left and in on the table focused, s each. */
const SHADOW_HAND_S = 0.45;

/** The shadow lamp `shadowSpot` over the seats `built`: which seat it stands over, focusing a seat, and its hand-over
 * and sway each frame. */
export function createShadowLamp(shadowSpot: THREE.SpotLight, built: readonly Built[]) {
  /** The seat the shadow lamp stands over (-1: none yet); the seat it is being handed to, and when that began. */
  let fullAt = -1, handTo = -1, handAt = 0;
  /** The shadow lamp over seat `k`, that seat's own lamp off (the same light, moved), the last seat's own back on. */
  const lampOver = (k: number) => {
    const was = built[fullAt];
    if (was && fullAt !== k) was.spot.intensity = was.seat.state === 'open' ? ROOM_LAMP.power : 0;
    fullAt = k;
    const q = built[k];
    if (!q) return;
    shadowSpot.intensity = q.spot.intensity > 0 || q.seat.state === 'open' ? ROOM_LAMP.power : 0;
    q.spot.intensity = 0;
    shadowSpot.position.set(q.x, ROOM_LAMP.y - 0.08, 0.1); shadowSpot.target.position.set(q.x, 0, 0.05);
  };
  return {
    /** The seat the shadow lamp stands over (-1: none yet). */
    get fullAt(): number { return fullAt; },
    /** Seat `k`'s table in focus from time `t`, s (Room.focus). */
    focus(k: number, t: number): void {
      if (fullAt < 0) { lampOver(k); return; }
      if (k === fullAt && handTo < 0) return;
      handTo = k; handAt = t;
    },
    /** The hand-over and the lamp's sway at time `t`, s. */
    update(t: number): void {
      // The shadow lamp's hand-over: the shadows out on the table left, the light moved (the same light), in on the next.
      if (handTo >= 0) {
        const u = t - handAt;
        if (u >= SHADOW_HAND_S && fullAt !== handTo) lampOver(handTo);
        shadowSpot.shadow.intensity = u < SHADOW_HAND_S ? 1 - u / SHADOW_HAND_S : Math.min(1, (u - SHADOW_HAND_S) / SHADOW_HAND_S);
        if (u >= 2 * SHADOW_HAND_S) handTo = -1;
      }
      shadowSpot.position.x = (built[fullAt]?.x ?? 0) + Math.sin(t * 1.1 + fullAt * 1.7) * 0.012 * (CEILING_M - ROOM_LAMP.y);
    },
  };
}
