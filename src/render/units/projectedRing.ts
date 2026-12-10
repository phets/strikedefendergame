/**
 * A ring on the ground thrown by the projector (in the strike video game; the owner, 2026-12-10: "The ring at the
 * vehicle's foot should be drawn the same way as the frontline"): the finding rings and the hits' areas of
 * groundMarks.ts drawn as the front's zones are (src/render/marks/frontZones.ts, projector.ts): a thin bright line of
 * light with its glow, its colours parted toward the frame's corners, soft where the ground slopes out of the lens's
 * focus, dimmed and bent by the acetate's flaws, held to the ground.
 *
 * Light brightens what it falls on, so it cannot be one blend: two instanced meshes share the ring's geometry, matrices
 * and colours, the first multiplying the picture under it by (1 + lift × light), the second adding its own light.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, dFdx, dFdy, float, fwidth, length, normalWorld, positionWorld, uv, vec2, vec3 } from 'three/tsl';
import { LIGHT, lensAt, sheetAt, thrownLine } from '../marks/projector';

/** A projected ring's look: where its line runs (a share of the disc's radius), its colour (none: each instance's own,
 * `instanceColor`, which three multiplies in), and the node of its strength (0 to 1, each instance's). */
interface RingLook { at: number; rgb?: readonly [number, number, number]; strength: THREE.Node<'float'> }

/** The two meshes of a projected ring of at most `max` instances on `geometry` (a flat disc of radius 1 in its plane,
 * an instanced `aRadius` attribute its radius, m): `rings` the one to fill, `light` its second, which follows it. */
export function projectedRings(geometry: THREE.BufferGeometry, max: number, look: RingLook) {
  const radius = attribute<'float'>('aRadius', 'float'), local = uv().sub(0.5).mul(2);
  // (The sheet read at the ground point, its bend moving the ring's line as it moves the marks'.)
  const q = vec2(positionWorld.x, positionWorld.z.negate()), sheet = sheetAt(q, length(fwidth(q)));
  const share = length(local.mul(radius).add(sheet.bend)).div(radius.max(0.01)), perPx = fwidth(share).max(1e-5);
  const across = vec2(dFdx(share), dFdy(share).negate()).normalize();
  // (The ground's slope from the ring's tilt: rise over run.)
  const up = abs(normalWorld.y).max(0.2), slope = float(1).sub(up.mul(up)).sqrt().div(up);
  const rgb = look.rgb ? vec3(...look.rgb) : vec3(1, 1, 1);
  const light = thrownLine(share.sub(look.at).div(perPx), across, lensAt(slope).blur, rgb).mul(sheet.pass).mul(look.strength);
  const lift = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending });
  lift.blendSrc = THREE.DstColorFactor; lift.blendDst = THREE.OneFactor; lift.blendEquation = THREE.AddEquation;
  lift.blendSrcAlpha = THREE.ZeroFactor; lift.blendDstAlpha = THREE.OneFactor;
  lift.colorNode = light.mul(LIGHT.lift);
  const own = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  own.colorNode = light.mul(LIGHT.own);
  const rings = new THREE.InstancedMesh(geometry, lift, max), second = new THREE.InstancedMesh(geometry, own, max);
  // (The second reads the first's matrices and colours.)
  second.instanceMatrix = rings.instanceMatrix;
  if (!look.rgb) rings.instanceColor = second.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  for (const o of [rings, second]) { o.frustumCulled = false; o.count = 0; }
  return {
    rings,
    light: second,
    /** The second mesh brought into line with the first after its instances are set (its count, its order). */
    follow(): void { second.count = rings.count; second.renderOrder = rings.renderOrder; },
  };
}
