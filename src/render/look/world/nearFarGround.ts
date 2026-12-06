/**
 * The ground near and far (in the strike video game; G5 of the graphics plan, the owner's "Start G5" of 2026-12-06):
 * one material over the patch that works the full ground out (patchGround.ts: its layers, fields, edges, gardens,
 * water) only within NEAR_M + BAND_M of the camera, and beyond reads the plain ground's bake from above (groundBake.ts),
 * blended across the band by nearShare (src/render/ground/nearFar.ts). The full ground sits in a real branch of the
 * shader, so a far pixel skips its work, not only its weight.
 *
 * How the branch is kept sound: every output (colour, roughness, normal, light, the water's mask) is its own function,
 * `far.toVar(); If(near) assign(mix)`, all on the one condition, each working its share and its far value out at its
 * own top, from the pixel's place, the camera and the mesh's own normal attribute only (no node the full ground shares:
 * three builds a shared node once, where it is first used, so one first used inside a branch is unset outside it; the
 * first try lit the far ground dark by the geometry's normal, unset there). A value of the full ground first worked out
 * inside one output's branch is read again only inside another's, on the same condition, so it is set where it is read.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { Fn, If, cameraPosition, float, mix, normalGeometry, normalize, positionWorld, smoothstep, transformNormalToView, vec3 } from 'three/tsl';
import { BAND_M, NEAR_M } from '../../ground/nearFar';
import { waterMaskOf } from '../../ground/waterLook';

/** TSL values: a number, a direction or colour. */
type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;

/** The plain ground's roughness (as the bake's own material, groundBake.ts). */
const PLAIN_ROUGHNESS = 0.9;

/** The ground near and far: `full`, the patch's full material, near; `bakeColour`, the bake's colour at the pixel (the
 * scorch already over it), far. */
export function nearFarMaterial(full: THREE.MeshStandardNodeMaterial, bakeColour: V): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  /** `far` beyond the band; the full ground's `nearValue` blended in by the share where it is worked out. */
  const blended = <T extends F | V>(far: () => T, nearValue: T): T => Fn(() => {
    const share = float(1).sub(smoothstep(float(NEAR_M), float(NEAR_M + BAND_M), positionWorld.distance(cameraPosition))).toVar();
    const farValue = far(), out = farValue.toVar();
    If(share.greaterThan(0), () => { out.assign(mix(farValue, nearValue, share)); });
    return out;
  })() as unknown as T;
  material.colorNode = blended(() => bakeColour, full.colorNode as V);
  material.roughnessNode = blended(() => float(PLAIN_ROUGHNESS), (full.roughnessNode as F | null) ?? float(PLAIN_ROUGHNESS));
  // (The far ground lit by the mesh's own normal, as the plain ground; the near by the textures' and the fields'.)
  const farNormal = () => transformNormalToView(normalize(normalGeometry));
  material.normalNode = full.normalNode ? normalize(blended(farNormal, full.normalNode as V)) : farNormal();
  // (The water's sky and glint, and its mask for the reflections, near only: the bake has the water's plain sky.)
  if (full.emissiveNode) material.emissiveNode = blended(() => vec3(0, 0, 0), full.emissiveNode as V);
  const wet = waterMaskOf.get(full);
  if (wet) waterMaskOf.set(material, blended(() => float(0), wet));
  return material;
}
