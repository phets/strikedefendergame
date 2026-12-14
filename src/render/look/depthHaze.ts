/**
 * The haze over the battle's world (a video game): the look pages' valley haze (distance haze in the sky's colour and a
 * thin height fog in the Ulster's valley) and the game's depth haze over the far ground.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { densityFogFactor, exponentialHeightFogFactor, float, fog, rangeFogFactor, renderGroup, uniform, vec3 } from 'three/tsl';

/** How much of the depth haze is laid (1; 0 while the projector alone lights the battle, projectorLamp.ts: the map
 * room has no haze). A uniform in the render's group (projectorLamp.ts), so the switch builds no shader again. */
export const HAZE_SHARE = uniform(1).setGroup(renderGroup);

/** The haze's colour near the horizon (the sky's own there, a little greyed). */
const HAZE = new THREE.Color(0xc9d8e6);
/** How far above sea level the valley's height fog reaches round Geisa, m (its floor at about 285 m). TSL's height fog
 * squares density × height below its top × view depth, so its density is of the order of 1e-5. */
const FOG_TOP = 330;

/** The look pages' haze on `scene`: distance haze from 3 km, and the valley's thin height fog. */
export function valleyHaze(scene: THREE.Scene): void {
  type F = THREE.Node<'float'>;
  const far = rangeFogFactor(float(3000), float(16000)) as unknown as F, low = exponentialHeightFogFactor(float(0.000006), float(FOG_TOP)) as unknown as F;
  scene.fog = null;
  scene.fogNode = fog(vec3(HAZE.r, HAZE.g, HAZE.b), far.max(low.mul(0.35)));
}

/** The depth haze: the distance at which it reaches 63 % of DEPTH_HAZE.most (exp2: a tenth at a third of it), m, and its
 * most; and the sky's colour near the horizon (the day's sky shader at the horizon, measured off its pictures). */
const DEPTH_HAZE = { halfAt: 7000, most: 0.96 } as const, HORIZON = new THREE.Color(0xd4e0ea);

/** The game's look view (lookView.ts), with the far ground round the patch (farGround.ts): depth haze only, over real
 * ground, thickening with the distance from the camera (never a wall at a map coordinate), translucent, the colour of
 * the sky near the horizon, so ground shows through it until far away. */
export function depthHaze(scene: THREE.Scene): void {
  type F = THREE.Node<'float'>;
  // (No valley fog here: over the far ground's low fields it pooled into white blotches.)
  const depth = densityFogFactor(float(1 / DEPTH_HAZE.halfAt)) as unknown as F;
  scene.fogNode = fog(vec3(HORIZON.r, HORIZON.g, HORIZON.b), depth.mul(DEPTH_HAZE.most).mul(HAZE_SHARE));
}
