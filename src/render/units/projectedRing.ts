/**
 * A ring on the ground thrown by the projector (in the strike video game; the owner, 2026-12-10: "The ring at the
 * vehicle's foot should be drawn the same way as the frontline"): the finding rings and the hits' areas of
 * groundMarks.ts drawn as the front's zones are (src/render/marks/frontZones.ts, projector.ts): a straight line of
 * felt-tip ink on the projector's sheet, its stroke streaky and uneven (feltTip.ts), its colours' shadows parted by
 * the lens (projector.ts lensShift), soft where the ground slopes out of the lens's focus, bent by the acetate's flaws, held to the
 * ground.
 *
 * Ink only holds light back (the owner, 2026-12-11), so the ring multiplies the picture under it: what it writes is the
 * share of the light its ink holds back, and the blend keeps the rest (`dst × (1 - src)`); a zero written (the other
 * attachments: the normals, the glare's light) leaves what is under it as it was. Its colour is each instance's
 * `instanceColor` (three multiplies it in), written as the ink's hold, 1 less what it lets through (`inkHold`).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, atan, attribute, dot, float, fwidth, length, normalWorld, positionWorld, uv, vec2, vec3 } from 'three/tsl';
import { lensAt, lensShift, sheetAt, thrownInk } from '../marks/projector';
import { feltAt, strokeDensity } from '../marks/feltTip';
import { inkRgb } from '../marks/feltGrain';

/** How much of each channel's light an ink of authored colour `rgb` holds back (1 less what it lets through,
 * feltGrain.ts inkRgb): a projected ring's instance colour. */
export const inkHold = (rgb: readonly number[]): [number, number, number] => inkRgb(rgb).map(c => 1 - c) as [number, number, number];

/** A projected ring's look: where its line runs (a share of the disc's radius), its ink's colour (none: each instance's
 * own, `instanceColor` written as inkHold's, which three multiplies in), and the node of its strength (0 to 1, each
 * instance's). */
interface RingLook { at: number; rgb?: readonly [number, number, number]; strength: THREE.Node<'float'> }

/** The meshes of a projected ring of at most `max` instances on `geometry` (a flat disc of radius 1 in its plane, an
 * instanced `aRadius` attribute its radius, m): `rings` the one to fill; `light`, `follow` kept for the callers (ink
 * needs one draw: `light` is never drawn). */
export function projectedRings(geometry: THREE.BufferGeometry, max: number, look: RingLook) {
  const radius = attribute<'float'>('aRadius', 'float'), local = uv().sub(0.5).mul(2);
  // (The sheet read at the ground point, its bend moving the ring's line as it moves the marks'.)
  const q = vec2(positionWorld.x, positionWorld.z.negate()), mpp = length(fwidth(q)), sheet = sheetAt(q, mpp);
  const bent = local.mul(radius).add(sheet.bend), share = length(bent).div(radius.max(0.01)), perPx = fwidth(share).max(1e-5);
  // (The ground's slope from the ring's tilt: rise over run.)
  const up = abs(normalWorld.y).max(0.2), slope = float(1).sub(up.mul(up)).sqrt().div(up);
  // (The felt along the ring, m round it, and across it.)
  const off = share.sub(look.at).div(perPx), along = atan(bent.y, bent.x).mul(radius.mul(look.at));
  const felt = strokeDensity(feltAt(along, share.sub(look.at).mul(radius), mpp), abs(off).div(2.9));
  const hold = look.rgb ? vec3(...inkHold(look.rgb)) : vec3(1, 1, 1);
  const ink = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending });
  ink.blendSrc = THREE.ZeroFactor; ink.blendDst = THREE.OneMinusSrcColorFactor; ink.blendEquation = THREE.AddEquation;
  ink.blendSrcAlpha = THREE.ZeroFactor; ink.blendDstAlpha = THREE.OneFactor;
  // (The lens's parting across the ring: its shift along the way out from the ring's middle, in px.)
  const parting = dot(bent.div(length(bent).max(1e-4)), lensShift(q, mpp)).div(perPx.mul(radius).max(1e-5));
  ink.colorNode = thrownInk(off, parting, lensAt(slope).blur).mul(felt).mul(look.strength).clamp(0, 1).mul(hold);
  const rings = new THREE.InstancedMesh(geometry, ink, max), second = new THREE.InstancedMesh(geometry, ink, max);
  second.instanceMatrix = rings.instanceMatrix; second.visible = false;
  if (!look.rgb) rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  for (const o of [rings, second]) { o.frustumCulled = false; o.count = 0; }
  return {
    rings,
    light: second,
    /** Kept for the callers: the one mesh draws the whole ring. */
    follow(): void { second.count = 0; },
  };
}
