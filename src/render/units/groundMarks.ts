/**
 * What the game marks on the look (lookView.ts), in the world, never flat on the screen (the owner: the HUD "a
 * placeholder far from AAA"; the lead: overlays sit in the world, on the ground, with depth and soft edges):
 *
 * - **finding rings**: round every running vehicle, a soft ring on the ground in the enemy's colour (darker as it is
 *   hurt), a little wider than the vehicle and never under RING_MIN_PX on the screen, stronger where the vehicle is small
 *   on the screen (the owner's choice with the 1.5× vehicles);
 * - **scorch marks**: where a hit landed, a crater burnt dark at its middle, the scorch falling off round it, its edge
 *   ragged and soft (no stain over the hit's area);
 * - **bursts**: the flash at the hit's true size, glowing at its middle and soft at its rim, growing then sinking.
 * - **the hit's true area**: a thin soft ring on the ground at the hit's true radius, fading over AREA_S s (so a mark
 *   touching a vehicle means it was hurt while the strike lands).
 *
 * The rings and marks lie on the drawn ground's plane under their middle (tilted with its slope), lifted clear of its
 * relief across them.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, normalView, positionViewDirection, positionWorld, smoothstep, uv, vec3 } from 'three/tsl';
import type { BurstPose, UnitPose } from '../view';
import { HIGHLIGHT } from './lookUnits';
import { uploadUsed } from '../uploadUsed';
import type { HeightFn, MetresPerPx } from '../types';

/** Where a mark's or ring's footprint is tested against the ground: its four diagonal corners (a share of its radius). */
const CORNERS = [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] as const;

/** The most rings, bursts and marks drawn at once. */
const MAX_UNITS = 400, MAX_BURSTS = 200, MAX_MARKS = 4000;
/** Under this length on the screen, px, a vehicle gets its finding ring, this radius on the screen, px. */
/** The finding ring (the owner's choice with the 1.5× vehicles: a ring on the ground keeps each one findable from play
 * height): its radius over the vehicle's drawn length, at least RING_MIN_PX on the screen; its strength where the
 * vehicle is large on the screen and where it is small (RING_SMALL_PX long or less). */
const RING_OVER_LENGTH = 0.75, RING_MIN_PX = 13, RING_SMALL_PX = 12, RING_ALPHA = { large: 0.8, small: 1 } as const;
/** A scorch mark's radius over the hit's (the hit's area itself is not drawn). */
const MARK_SIZE = 0.6;
/** How long a hit's true area shows as a ring on the ground, s, and how wide its band is over its radius (the lead's
 * choice: the hit's area marked while the strike lands, so "a mark touching a vehicle means it was hurt" holds then,
 * and nothing stains the town afterwards). */
const AREA_S = 4, AREA_BAND = 0.08;
/** How long a burst shows, s. */
const BURST_S = 1.6;
/** The vehicle's drawn length per metre of body radius (lookUnits.ts). */
const LENGTH_PER_BODY = 1.75;
/** The rings' colours by health (the stand-in's). */
/** The enemy's colour (a muted red, not a signal red), darker as it is hurt. */

/** A flat disc's soft opacity: 1 inside `inner` of its radius, fading to 0 at its rim (uv's centre at 0.5). */
const radial = () => uv().sub(0.5).length().mul(2);

/** The overlays' layer: added to `scene`, updated each frame; `isWater(x, y)`: whether the land there is water (no scorch
 * laid there). */
export function createGroundMarks(scene: THREE.Scene, surfaceAt: HeightFn, isAntiAir: (type: string) => boolean = () => false, isWater: (x: number, y: number) => boolean = () => false) {
  // (No haze on the rings: at 1,500 m it paled them against the ground while the glyphs held.)
  const ringMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const r = radial();
  // A soft band (its inner and outer edges feathered), a faint fill inside it, each ring's strength its own.
  const ringGeometry = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), ringAlpha = new Float32Array(MAX_UNITS);
  ringGeometry.setAttribute('aRingAlpha', new THREE.InstancedBufferAttribute(ringAlpha, 1));
  // (The lead: a saturated colour found nowhere else, a bright core line, a crisp edge, holding over grass and roofs
  // alike.) A band of the signal colour with a brighter core line, and a dark rim outside it so it reads on light roofs
  // as on dark grass; crisp edges.
  const band = smoothstep(0.6, 0.63, r).mul(float(1).sub(smoothstep(0.83, 0.86, r)));
  const core = smoothstep(0.69, 0.71, r).mul(float(1).sub(smoothstep(0.75, 0.77, r)));
  const dark = smoothstep(0.85, 0.87, r).mul(float(1).sub(smoothstep(0.95, 0.98, r)));
  ringMaterial.colorNode = mix(vec3(1, 1, 1).mul(core.mul(1.6).add(1)), vec3(0.02, 0.02, 0.02), dark);
  ringMaterial.opacityNode = band.max(dark.mul(0.6)).mul(attribute<'float'>('aRingAlpha', 'float'));
  const rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, MAX_UNITS);
  const markMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  // Burnt dark in the middle, browner out to a ragged rim.
  const rag = mx_noise_float(positionWorld.mul(0.35)).mul(0.18), rm = radial().add(rag);
  // The crater burnt dark at its middle, the scorch falling off round it to nothing at the disc's rim (MARK_SIZE of the
  // hit's radius): damage where the bomb fell, no stain over the hit's area (the lead on the first cut).
  // (Clearly darker since the explosions grew, 2026-11-27: the place must look hit.)
  markMaterial.colorNode = mix(vec3(0.012, 0.01, 0.008), vec3(0.07, 0.055, 0.04), smoothstep(0.15, 0.65, rm));
  markMaterial.opacityNode = float(1).sub(smoothstep(0.25, 1, rm)).pow(1.2).mul(0.96);
  const marks = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), markMaterial, MAX_MARKS);
  // The flash: additive, bright where the sphere faces the eye, nothing at its rim.
  const burstMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const facing = normalView.dot(positionViewDirection).abs();
  burstMaterial.colorNode = vec3(1.0, 0.62, 0.22).mul(facing.pow(1.6)).mul(1.4);
  const bursts = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 12), burstMaterial, MAX_BURSTS);
  rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3), 3);
  bursts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BURSTS * 3), 3);
  for (const o of [rings, marks, bursts]) { o.frustumCulled = false; o.count = 0; }
  marks.renderOrder = 1;
  rings.renderOrder = 2;
  bursts.renderOrder = 3;
  // The hit's true area (BurstPose.radius): a thin soft ring on the ground, fading over AREA_S s.
  const areaGeometry = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), areaFade = new Float32Array(MAX_BURSTS);
  areaGeometry.setAttribute('aFade', new THREE.InstancedBufferAttribute(areaFade, 1));
  const areaMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const ar = radial();
  areaMaterial.colorNode = vec3(1.0, 0.72, 0.3);
  areaMaterial.opacityNode = smoothstep(1 - AREA_BAND * 2, 1 - AREA_BAND, ar).mul(float(1).sub(smoothstep(1 - AREA_BAND * 0.3, 1, ar))).mul(attribute<'float'>('aFade', 'float').sqrt());
  const areas = new THREE.InstancedMesh(areaGeometry, areaMaterial, MAX_BURSTS);
  areas.frustumCulled = false;
  areas.count = 0;
  areas.renderOrder = 2;
  scene.add(marks, rings, bursts, areas);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  /** A disc of radius `rad` at (x, y) laid on the ground's plane there, lifted clear of its relief. */
  const lay = (x: number, y: number, rad: number) => {
    const z0 = surfaceAt(x, y), zx = surfaceAt(x + rad, y) - surfaceAt(x - rad, y), zy = surfaceAt(x, y + rad) - surfaceAt(x, y - rad);
    n.set(-zx / (2 * rad), 1, zy / (2 * rad)).normalize();
    let off = 0;
    for (const [dx, dy] of CORNERS) {
      const plane = z0 + (dx * zx) / 2 + (dy * zy) / 2;
      off = Math.max(off, surfaceAt(x + dx * rad, y + dy * rad) - plane);
    }
    m.compose(p.set(x, z0 + 0.25 + off, -y), q.setFromUnitVectors(up, n), sc.set(rad, 1, rad));
  };
  let laid = 0;
  return {
    /** Draws the rings of `units` too small to find, the bursts of the last BURST_S s before `time` and a mark for
     * every hit landed; `metresPerPx(x, y, z)` the metres a pixel covers there. */
    update(units: readonly UnitPose[], recent: readonly BurstPose[], landed: readonly BurstPose[], time: number, metresPerPx: MetresPerPx) {
      // The marks laid once each, as they land (they never move; they grow at the list's end, and a restart starts it
      // again): laid every frame, they were most of the layer's work in a busy minute.
      if (landed.length < laid) laid = 0;
      if (landed.length > laid) {
        const from = laid;
        // (None on the water, the owner's rule: a hit there leaves no scorch; its mark laid at no size.)
        for (; laid < landed.length && laid < MAX_MARKS; laid++) { const h = landed[laid]!; if (isWater(h.x, h.y)) m.makeScale(0, 0, 0); else lay(h.x, h.y, h.radius * MARK_SIZE); marks.setMatrixAt(laid, m); }
        marks.instanceMatrix.clearUpdateRanges();
        marks.instanceMatrix.addUpdateRange(from * 16, (laid - from) * 16);
        marks.instanceMatrix.needsUpdate = true;
        laid = landed.length;
      }
      marks.count = Math.min(laid, MAX_MARKS);
      let k2 = 0;
      for (let k = 0; k < Math.min(MAX_UNITS, units.length); k++) {
        const u = units[k]!, mpp = metresPerPx(u.x, u.y, u.z);
        // Every running vehicle; none round a knocked-out one (its wreck tells).
        if (u.health <= 0) continue;
        const px = (LENGTH_PER_BODY * u.body) / mpp, small = 1 - Math.min(1, Math.max(0, (px - RING_SMALL_PX) / (RING_SMALL_PX * 3)));
        // (Full colour whatever its health: a hurt vehicle is no harder to find.)
        c.copy(isAntiAir(u.type) ? HIGHLIGHT.antiAir : HIGHLIGHT.enemy);
        lay(u.x, u.y, Math.max(RING_OVER_LENGTH * LENGTH_PER_BODY * u.body, RING_MIN_PX * mpp));
        rings.setMatrixAt(k2, m);
        ringAlpha[k2] = RING_ALPHA.large + (RING_ALPHA.small - RING_ALPHA.large) * small;
        rings.setColorAt(k2++, c);
      }
      rings.count = k2;
      uploadUsed(ringGeometry.getAttribute('aRingAlpha') as THREE.InstancedBufferAttribute, k2);
      uploadUsed(rings.instanceMatrix, k2);
      uploadUsed(rings.instanceColor, k2);
      let b = 0;
      for (const h of recent) {
        const age = time - h.t;
        if (age < 0 || age > BURST_S || b >= MAX_BURSTS) continue;
        // The flash at the area's true size: it grows to it, then sinks and fades.
        const rad = h.radius * Math.min(1, 0.3 + age / 0.4) * (1 - 0.3 * (age / BURST_S)), glow = Math.max(0, 1 - age / BURST_S);
        m.compose(p.set(h.x, surfaceAt(h.x, h.y) + rad * 0.4, -h.y), q.identity(), sc.set(rad, rad * 0.8, rad));
        bursts.setMatrixAt(b, m);
        bursts.setColorAt(b++, c.setRGB(glow, glow, glow));
      }
      bursts.count = b;
      let a = 0;
      // (From the landed hits: the snapshot's recent bursts reach back only some seconds.)
      for (let i = landed.length - 1; i >= 0; i--) {
        const h = landed[i]!;
        const age = time - h.t;
        if (age < 0 || age > AREA_S || a >= MAX_BURSTS) continue;
        lay(h.x, h.y, h.radius);
        areas.setMatrixAt(a, m);
        areaFade[a++] = 1 - age / AREA_S;
      }
      areas.count = a;
      uploadUsed(areas.instanceMatrix, a);
      uploadUsed(areaGeometry.getAttribute('aFade') as THREE.InstancedBufferAttribute, a);
      uploadUsed(bursts.instanceMatrix, b);
      uploadUsed(bursts.instanceColor, b);
    },
    dispose() { for (const o of [marks, rings, bursts, areas]) { scene.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } },
  };
}
