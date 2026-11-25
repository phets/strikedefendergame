/**
 * The game's vehicles on the look (lookView.ts): each UnitPose drawn with 3D MODELS' T-72 (packed/vehicles/t72.glb), at
 * the rules' drawn size (the body's length, balance.json column.body), draped on the patch's drawn ground and tilted to
 * its slope, its turret and gun turned as the pose says; a knocked-out vehicle dark and burnt. The rules' x and y are
 * kept (what is hit is what is drawn); only its height and tilt come from the drawn ground (the Architect's agreement: a
 * few decimetres at most along the routes).
 *
 * Its level by its size on the screen (the lead's tank levels item): the near level (road wheels, finer tracks and
 * turret) once it is drawn LEVEL_PX.near px long or more, the far one (hull, turret, gun) under LEVEL_PX.far, the middle
 * between; its tracks' links running as it drives (trackScroll.ts).
 *
 * One instanced mesh per part and level, so a wave of any size is at most fifteen draw calls (and as many again for the
 * silhouettes through cover).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, cameraFar, cameraNear, float, normalMap, normalView, positionView, positionViewDirection, texture, viewZToPerspectiveDepth } from 'three/tsl';
import { gltfLoader } from '../look/ktx2';
import type { UnitPose } from '../view';
import { linkLength, scrolledUv, trackRuns } from './trackScroll';

/** The most vehicles drawn at once. */
const MAX_UNITS = 400;
/** A vehicle's drawn length per metre of body radius (the stand-in's box, src/render/standin/units.ts). */
const LENGTH_PER_BODY = 1.75;
/** A knocked-out vehicle's tone (burnt), and a hurt one's at no health left (it darkens as it is hurt). */
const BURNT = new THREE.Color(0.16, 0.14, 0.12), WORN = new THREE.Color(0.62, 0.6, 0.58), WHOLE = new THREE.Color(1, 1, 1);
/** The model's levels and their parts, by node name (the same pivots in each: hull > turret (its ring) > gun (its
 * trunnions); the tracks and road wheels the hull's). */
const LEVELS = [
  { name: 'near', parts: ['hull', 'tracks_L', 'tracks_R', 'turret', 'gun', 'wheels_L', 'wheels_R'] },
  { name: 'middle', parts: ['hull', 'tracks_L', 'tracks_R', 'turret', 'gun'] },
  { name: 'far', parts: ['hull', 'turret', 'gun'] },
] as const;
/** The drawn length on the screen, px, from which a vehicle takes the near level, and under which the far one. */
export const LEVEL_PX = { near: 110, far: 22 } as const;
/** The highlight (the owner after playing the look build: "The units are very hard to spot, they need to be
 * highlighted in some way"): the enemy's colour, and the anti-aircraft vehicles' own (told apart at a glance); a rim
 * of it on the vehicle where its sides turn from the eye; its silhouette, dimmed, through whatever stands in front of
 * it (a roof, a house, trees). Strongest where the vehicle is small on the screen (FULL_PX long or less), weakest where
 * it is large (FAINT_PX or more). */
// (Signal colours found nowhere else in the scene, the roofs owning orange-red; within white, so the day's tone
// mapping (AgX) leaves them saturated: brighter than white, it pales them to pink.)
export const HIGHLIGHT = { enemy: new THREE.Color(0.9, 0.0, 0.015), antiAir: new THREE.Color(0.95, 0.6, 0.0), rim: 1.6, through: 0.42, clear: 4, FULL_PX: 14, FAINT_PX: 90, faint: 0.22 } as const;

/** How strongly a vehicle `px` long on the screen is highlighted: 1 small, HIGHLIGHT.faint at FAINT_PX, none from twice
 * that (close in, on the near level, the rim would paint the dark tank red all over). */
export const highlightAt = (px: number) => {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  if (px > HIGHLIGHT.FAINT_PX) return HIGHLIGHT.faint * (1 - clamp((px - HIGHLIGHT.FAINT_PX) / HIGHLIGHT.FAINT_PX));
  return HIGHLIGHT.faint + (1 - HIGHLIGHT.faint) * (1 - clamp((px - HIGHLIGHT.FULL_PX) / (HIGHLIGHT.FAINT_PX - HIGHLIGHT.FULL_PX)));
};

/** The level a vehicle drawn `px` long takes: 0 near, 1 middle, 2 far. */
export const levelAt = (px: number) => (px >= LEVEL_PX.near ? 0 : px < LEVEL_PX.far ? 2 : 1);

/** A part of one level: its meshes (the vehicle and its silhouette through cover), its rest matrix under its parent. */
type Part = { name: string; inst: THREE.InstancedMesh; ghost: THREE.InstancedMesh; rest: THREE.Matrix4 };
/** A level: its parts, its vehicles' highlights and track runs (instance attributes its parts share), the length of
 * track one link covers, and how many vehicles it draws this frame. */
type Level = { parts: Part[]; hi: THREE.InstancedBufferAttribute; track: THREE.InstancedBufferAttribute; link: number; n: number };

/** The node `name` under `level` (the loader names a repeated node `name_N`: the levels share their parts' names). */
function nodeOf(level: THREE.Object3D, name: string): THREE.Object3D {
  let hit: THREE.Object3D | undefined;
  level.traverse(o => { if (!hit && (o.name === name || new RegExp(`^${name}_[0-9]+$`).test(o.name))) hit = o; });
  if (!hit) throw new Error(`t72.glb: no ${name} in its ${level.name} level`);
  return hit;
}

/** A level's parts, added to `scene`. */
function levelOf(scene: THREE.Scene, root: THREE.Object3D, name: string, parts: readonly string[]): Level {
  const level = root.getObjectByName(name)!, dynamic = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * size), size).setUsage(THREE.DynamicDrawUsage);
  const hi = dynamic(4), track = dynamic(2);
  let link = 1;
  const out = parts.map(part => {
    const n = nodeOf(level, part), m = (n as THREE.Mesh).isMesh ? (n as THREE.Mesh) : (n.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh);
    const geo = m.geometry.clone(), side = part === 'tracks_L' ? 'x' : part === 'tracks_R' ? 'y' : undefined;
    geo.setAttribute('aHighlight', hi);
    if (side) { geo.setAttribute('aTrack', track); link = linkLength(geo); }
    const inst = new THREE.InstancedMesh(geo, rimmed(m.material as THREE.MeshStandardMaterial, side), MAX_UNITS);
    inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3).fill(1), 3);
    inst.castShadow = inst.receiveShadow = true;
    // Its silhouette through what covers it: the same instances, drawn only where something nearer hides them.
    const ghost = new THREE.InstancedMesh(geo, throughCover(), MAX_UNITS);
    ghost.instanceMatrix = inst.instanceMatrix;
    ghost.renderOrder = 10;
    for (const o of [inst, ghost]) { o.frustumCulled = false; o.count = 0; }
    scene.add(inst, ghost);
    return { name: part, inst, ghost, rest: n.matrix.clone() };
  });
  return { parts: out, hi, track, link, n: 0 };
}

/** The vehicles layer: added to `scene`, updated each frame with the snapshot's units. */
export async function lookUnits(scene: THREE.Scene, url: string, surfaceAt: (x: number, y: number) => number, isAntiAir: (type: string) => boolean = () => false): Promise<{ update(units: readonly UnitPose[], perPx: (x: number, y: number, z: number) => number): void; dispose(): void }> {
  const gltf = await gltfLoader().loadAsync(url), root = gltf.scene.children[0] ?? gltf.scene;
  const real = (root.userData as { size?: { length: number } }).size?.length ?? 6.95;
  gltf.scene.updateMatrixWorld(true);
  const levels = LEVELS.map(l => levelOf(scene, gltf.scene, l.name, l.parts));
  // The tracks' distance from the middle, in the model's metres (for how far each runs on a turn).
  const gauge = Math.abs(nodeOf(gltf.scene.getObjectByName('middle')!, 'tracks_L').position.x), runs = trackRuns();
  const base = new THREE.Matrix4(), hull = new THREE.Matrix4(), turret = new THREE.Matrix4(), gun = new THREE.Matrix4(), turn = new THREE.Matrix4(), part = new THREE.Matrix4();
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ'), c = new THREE.Color();
  /** `u`'s base matrix, draped on the drawn ground: its height the ground's under its middle; its pitch and roll from
   * the ground under its ends and sides (the drawn length and width). Forward is −Z (north at heading 0); the heading
   * turns it clockwise from north. */
  const drape = (u: UnitPose, len: number, scale: number) => {
    const fx = Math.sin(u.heading), fy = Math.cos(u.heading), half = len / 2, side = (len * 0.52) / 2;
    const zf = surfaceAt(u.x + fx * half, u.y + fy * half), zb = surfaceAt(u.x - fx * half, u.y - fy * half);
    const zr = surfaceAt(u.x + fy * side, u.y - fx * side), zl = surfaceAt(u.x - fy * side, u.y + fx * side);
    const pitch = Math.atan2(zf - zb, len), roll = Math.atan2(zl - zr, 2 * side);
    return base.compose(p.set(u.x, (zf + zb + zr + zl) / 4, -u.y), q.setFromEuler(e.set(pitch, -u.heading, roll)), s.setScalar(scale));
  };
  /** Lays `u` as vehicle `k` of `level`. */
  const lay = (level: Level, k: number, u: UnitPose, len: number, scale: number, strength: number) => {
    drape(u, len, scale);
    c.copy(u.health <= 0 ? BURNT : WORN).lerp(WHOLE, u.health <= 0 ? 0 : Math.max(0, Math.min(1, u.health)));
    for (const pt of level.parts) {
      // (The parts in order, each after its parent: the turret turns on its ring, the gun in elevation.)
      if (pt.name === 'hull') hull.multiplyMatrices(base, pt.rest);
      else if (pt.name === 'turret') turret.multiplyMatrices(hull, pt.rest).multiply(turn.makeRotationY(-u.turret));
      else if (pt.name === 'gun') gun.multiplyMatrices(turret, pt.rest).multiply(turn.makeRotationX(u.gun));
      else part.multiplyMatrices(hull, pt.rest);
      pt.inst.setMatrixAt(k, pt.name === 'hull' ? hull : pt.name === 'turret' ? turret : pt.name === 'gun' ? gun : part);
      pt.inst.setColorAt(k, c);
    }
    const col = isAntiAir(u.type) ? HIGHLIGHT.antiAir : HIGHLIGHT.enemy, run = runs.of(u, gauge * scale);
    level.hi.setXYZW(k, col.r, col.g, col.b, strength);
    level.track.setXY(k, run.left / scale / level.link, run.right / scale / level.link);
  };
  return {
    update(units, perPx) {
      for (const level of levels) level.n = 0;
      for (let k = 0; k < Math.min(MAX_UNITS, units.length); k++) {
        const u = units[k]!, len = LENGTH_PER_BODY * u.body, px = len / perPx(u.x, u.y, u.z), level = levels[levelAt(px)]!;
        // The highlight: none on a wreck; else its kind's colour, as strong as it is small on the screen.
        lay(level, level.n++, u, len, len / real, u.health <= 0 ? 0 : highlightAt(px));
      }
      for (const level of levels) {
        level.hi.needsUpdate = level.track.needsUpdate = true;
        for (const pt of level.parts) {
          pt.inst.count = pt.ghost.count = level.n;
          pt.inst.instanceMatrix.needsUpdate = true;
          if (pt.inst.instanceColor) pt.inst.instanceColor.needsUpdate = true;
        }
      }
    },
    dispose() { for (const level of levels) for (const pt of level.parts) for (const o of [pt.inst, pt.ghost]) { scene.remove(o); o.dispose(); } },
  };
}

/** The model's material, with the highlight's rim: its colour where the vehicle's surface turns from the eye (a fresnel
 * edge), as strong as the vehicle's highlight; on a track (`side` its run's component of aTrack), its links running. */
function rimmed(src: THREE.MeshStandardMaterial, side?: 'x' | 'y'): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: src.aoMap, roughness: src.roughness, metalness: src.metalness });
  const h = attribute<'vec4'>('aHighlight', 'vec4'), edge = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2.5);
  mat.emissiveNode = h.xyz.mul(edge.mul(HIGHLIGHT.rim).mul(h.w));
  if (side && src.map && src.normalMap && src.roughnessMap) {
    // Every map read at the shifted coordinates (glTF's ORM: occlusion R, roughness G, metalness B).
    const st = scrolledUv(side === 'x' ? attribute<'vec2'>('aTrack', 'vec2').x : attribute<'vec2'>('aTrack', 'vec2').y), at = (t: THREE.Texture) => texture(t, st.uv).grad(st.dx, st.dy);
    const orm = at(src.roughnessMap);
    mat.colorNode = at(src.map);
    mat.normalNode = normalMap(at(src.normalMap));
    mat.roughnessNode = orm.g.mul(src.roughness);
    mat.metalnessNode = orm.b.mul(src.metalness);
    mat.aoNode = orm.r;
  }
  return mat;
}

/** The silhouette through cover: the highlight's colour, dimmed, drawn only where something nearer (a roof, a wall, a
 * crown) hides the vehicle (the depth test reversed, taken HIGHLIGHT.clear m nearer), soft at its outline; never written
 * to the depth. */
function throughCover(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth });
  const h = attribute<'vec4'>('aHighlight', 'vec4'), face = normalView.dot(positionViewDirection).abs();
  // Its depth taken HIGHLIGHT.clear m nearer the eye, so the vehicle's own parts (a turret over its hull) never count as
  // what covers it; a roof, a wall or a crown well in front of it does.
  mat.depthNode = viewZToPerspectiveDepth(positionView.z.add(HIGHLIGHT.clear), cameraNear, cameraFar);
  mat.colorNode = h.xyz;
  mat.opacityNode = h.w.mul(HIGHLIGHT.through).mul(face.mul(0.5).add(0.5));
  return mat;
}
