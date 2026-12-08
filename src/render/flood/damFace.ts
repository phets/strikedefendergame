/**
 * The dam's masonry and its wear (in the strike video game; the owner, 2026-12-02: buildings "damaged in stages and have
 * parts of them crumble before they collapse completely"; the dam is worn as a building is, src/rules/dam.ts). The
 * patch's ground has the dam in it as a bank (the survey's model); this lays a masonry wall over it: the crest's road
 * standing a few metres over the lake (DrawnDam.top), its lake face dropping into the water, its valley face steep from the crest and then
 * on the bank, in coursed granite.
 *
 * The rules' wear (Snapshot.dam.damage, 0 to 1) shows in stages, round the heavy hits that landed on it (the snapshot's
 * marks near the crest), as the houses' do (houseStages.ts), from the stage's time:
 * - **cracks** from the first wear: dark lines running from the hits, longer as it wears;
 * - **spalling** from SPALL: the face's skin knocked off round the hits, the paler stone behind and dark holes;
 * - **seeping** from SEEP: the lake's water running dark down the face from the cracks;
 * - **the breach** (floodLayer.ts): the gap opens from the point nearest the breaching hit, both ways along the crest at
 *   floodWater.ts's WIDEN, down to the valley face's foot; what stands either side of it stays, broken.
 *
 * A stand-in until 3D Models' modelled crest and breach (their staged bakes) land: one mesh, one material.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, dFdx, dFdy, Discard, float, Fn, If, max, mix, mx_noise_float, normalize, normalWorld, smoothstep, transformNormalToView, uniform, vec3 } from 'three/tsl';
import type { HeightFn } from '../types';
import type { DrawnDam } from './floodLayer';
import { WIDEN } from './floodWater';

type V = THREE.Node<'vec3'>;

/** The crest's road's width, m; the lake face's depth into the water, m; the valley face's batter
 * near the crest (m down a metre out). */
export const ROAD_M = 7;
/** The parapets each side of the road: their height and thickness, m. */
const PARAPET = { high: 1.1, thick: 0.6 } as const;
const LAKE_FACE_M = 10, BATTER = 1.7;
/** The wear's stages (a share of the dam's hit points). */
const SPALL = 0.4, SEEP = 0.7;
/** How many hits the wear is drawn round. */
export const HITS = 6;
/** How far along the crest the gap may open from the dam's middle, a share of the crest's length either side (its ends
 * stay, tied into the hills). */
export const GAP_REACH = 0.38;

/** sRGB 0–255 to a linear colour node. */
const srgb = (r: number, g: number, b: number): V => vec3((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2);

/** The wall's geometry along `crest` over the drawn ground `heightAt`, its road at `top` m: columns every COLUMN_M m,
 * rows from the lake face over the road and down the valley face to the bank's foot. Attributes: `along` (m along the
 * crest), `down` (m from the crest's valley edge; negative on the road and the lake face) and `crest` (the road's
 * height, m). */
function damGeometry(crest: readonly (readonly [number, number])[], top: number, heightAt: HeightFn, downSign: number): THREE.BufferGeometry {
  const COLUMN_M = 3, ROW_M = 2, FACE_MOST = 80, FOOT_SLOPE = 0.35, pos: number[] = [], along: number[] = [], down: number[] = [], crestZ: number[] = [], index: number[] = [];
  const lengths = [0];
  for (let k = 1; k < crest.length; k++) lengths.push(lengths[k - 1]! + Math.hypot(crest[k]![0] - crest[k - 1]![0], crest[k]![1] - crest[k - 1]![1]));
  const length = lengths[lengths.length - 1]!, columns = Math.ceil(length / COLUMN_M) + 1;
  // The crest's profile, lake side to valley side: each row its offset from the valley edge, m, and its height over the
  // road (null: the valley face's, by the batter and the bank): the lake face from under the water, the lake parapet
  // with its coping, the road, the valley parapet, then the face.
  const P = PARAPET;
  const offsets: [number, number | null][] = [[-ROAD_M - P.thick - 0.01, -LAKE_FACE_M], [-ROAD_M - P.thick, P.high], [-ROAD_M - P.thick * 0.5, P.high + 0.12], [-ROAD_M, P.high], [-ROAD_M + 0.01, 0],
    [-ROAD_M * 0.5, 0.08], [-0.01, 0], [0, P.high], [P.thick * 0.5, P.high + 0.12], [P.thick, P.high], [P.thick + 0.01, 0]];
  for (let d = ROW_M; d <= FACE_MOST; d += ROW_M) offsets.push([P.thick + d, null]);
  for (let c = 0; c < columns; c++) {
    const s = Math.min(length, c * COLUMN_M);
    let k = 0;
    while (k + 2 < lengths.length && lengths[k + 1]! < s) k++;
    const [ax, ay] = crest[k]!, [bx, by] = crest[k + 1]!, l = lengths[k + 1]! - lengths[k]!, u = (s - lengths[k]!) / (l || 1);
    const x = ax + (bx - ax) * u, y = ay + (by - ay) * u, dx = (bx - ax) / (l || 1), dy = (by - ay) / (l || 1), ex = dy * downSign, ey = -dx * downSign;
    // The bank's foot: the first point down the face, past the crest's batter, where the ground levels out (a slope of
    // under FOOT_SLOPE); the face's rows past it are folded onto it.
    const groundAt = (d: number) => heightAt(x + ex * d, y + ey * d);
    let foot = ROW_M * 3;
    while (foot < FACE_MOST && (groundAt(foot) - groundAt(foot + 4)) / 4 > FOOT_SLOPE) foot += ROW_M;
    for (const [row, over] of offsets) {
      const d = Math.min(row, foot), px = x + ex * d, py = y + ey * d, g = heightAt(px, py);
      const z = over !== null ? top + over : Math.max(g + 0.4, top - (d - P.thick) * BATTER);
      pos.push(px, z, -py);
      along.push(s); crestZ.push(top); down.push(over !== null && over < -1 ? -ROAD_M - P.thick - 1 : d);
    }
  }
  const rows = offsets.length;
  for (let c = 0; c + 1 < columns; c++) for (let r = 0; r + 1 < rows; r++) { const a = c * rows + r, b = a + rows; index.push(a, a + 1, b + 1, a, b + 1, b); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  geometry.setAttribute('down', new THREE.Float32BufferAttribute(down, 1));
  geometry.setAttribute('crest', new THREE.Float32BufferAttribute(crestZ, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** The wall over `scene` for the drawn dam `dam` on `heightAt` (downstream: `downSign`'s side of the crest). */
export function createDamFace(scene: THREE.Scene, heightAt: HeightFn, dam: DrawnDam, downSign: number) {
  const geometry = damGeometry(dam.crest, dam.top, heightAt, downSign);
  let length = 0;
  for (let k = 1; k < dam.crest.length; k++) length += Math.hypot(dam.crest[k]![0] - dam.crest[k - 1]![0], dam.crest[k]![1] - dam.crest[k - 1]![1]);
  const wear = uniform(0), since = uniform(-1e6), gapAt = uniform(0);
  const hits = Array.from({ length: HITS }, () => uniform(new THREE.Vector4(0, 0, 0, 0)));
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  const s = attribute<'float'>('along', 'float'), down = attribute<'float'>('down', 'float'), y = attribute<'vec3'>('position', 'vec3').y;
  // The wear round the hits: each hit's reach grows with the wear (its .xy along and height on the face, .z its weight).
  const near = Fn(() => {
    const most = float(0).toVar();
    for (const h of hits) {
      const d = vec3(s.sub(h.x), y.sub(h.y), 0).length();
      most.assign(max(most, h.z.mul(smoothstep(float(8).add(wear.mul(45)), float(0), d))));
    }
    return most;
  })();
  // Coursed granite ashlar: courses 0.9 to 1.3 m high, each stone 1.6 to 3 m long, its joints staggered course by course;
  // each stone its own grey, warmer or cooler, its arrises worn (a bevel's shade along its joints).
  const course = y.div(1.1), row = course.floor(), rowSeed = mx_noise_float(vec3(row, 0.5, 31)).mul(0.5).add(0.5);
  const joint = s.div(float(1.9).add(rowSeed.mul(1.1))).add(rowSeed.mul(7.3)), stoneId = vec3(joint.floor(), row, 3);
  const across = joint.fract(), up = course.fract(), edge = max(abs(across.sub(0.5)).mul(2), abs(up.sub(0.5)).mul(2));
  const mortar = smoothstep(float(0.9), float(0.96), edge), bevel = smoothstep(float(0.7), float(0.92), edge);
  const stone = mx_noise_float(stoneId).mul(0.5).add(0.5), tint = mx_noise_float(stoneId.add(9.1)).mul(0.5).add(0.5);
  const grain = mx_noise_float(vec3(s.div(0.35), y.div(0.35), 5)).mul(0.06);
  const granite = mix(mix(srgb(136, 130, 118), srgb(104, 101, 96), stone), mix(srgb(140, 124, 104), srgb(112, 116, 118), tint), 0.3).add(grain);
  // Weathering: lime and rain streaks running down from the crest, darker and greener toward the foot (moss in the
  // joints), the copings paler.
  const streaks = mx_noise_float(vec3(s.div(2.2), y.div(30), 7)).mul(0.5).add(0.5), foot = smoothstep(float(4), float(28), down);
  const weathered = granite.mul(mix(float(1.06), float(0.78), streaks.mul(0.6).add(foot.mul(0.4)))).mul(mix(vec3(1, 1, 1), vec3(0.82, 0.92, 0.74), foot.mul(mortar.max(0.25))));
  const coping = down.lessThan(PARAPET.thick + 0.02).and(down.greaterThan(-ROAD_M - PARAPET.thick - 0.02)).and(y.greaterThan(attribute<'float'>('crest', 'float').add(PARAPET.high - 0.05)));
  const base = mix(weathered.mul(mix(float(1), float(0.72), bevel)).mul(mix(float(1), float(0.45), mortar)), srgb(176, 170, 156), coping.select(float(0.7), float(0)));
  // The stages: cracks (ridged noise, longer with the wear), spalling, seeping below them.
  const reach = max(near, wear.mul(0.35));
  const ridge = abs(mx_noise_float(vec3(s.div(7), y.div(9), 11)).add(mx_noise_float(vec3(s.div(2.3), y.div(3.1), 13)).mul(0.35)));
  const crack = smoothstep(float(0.05).mul(reach), float(0), ridge).mul(smoothstep(float(0), float(0.15), reach));
  const spall = smoothstep(float(SPALL), float(SPALL + 0.15), wear).mul(smoothstep(float(0.55), float(0.85), mx_noise_float(vec3(s.div(3.5), y.div(3.5), 17)).mul(0.5).add(0.5).add(near.mul(0.35))));
  const hole = spall.mul(smoothstep(float(0.72), float(0.9), mx_noise_float(vec3(s.div(1.6), y.div(1.6), 19)).mul(0.5).add(0.5)));
  const seep = smoothstep(float(SEEP), float(SEEP + 0.15), wear).mul(smoothstep(float(0.2), float(0.55), mx_noise_float(vec3(s.div(1.4), y.div(26), 23)).mul(0.5).add(0.5).add(near.mul(0.5)).sub(0.3))).mul(down.greaterThan(0).select(float(1), float(0)));
  // The road on the crest: grey asphalt between the parapets.
  const road = down.lessThan(-0.02).and(down.greaterThan(-ROAD_M + 0.02)).and(y.lessThan(attribute<'float'>('crest', 'float').add(0.2)));
  let colour: V = mix(base, srgb(64, 64, 62).mul(mx_noise_float(vec3(s.div(1.5), down.div(1.5), 41)).mul(0.1).add(1)), road.select(float(1), float(0)));
  colour = mix(colour, srgb(170, 160, 142), spall.mul(0.8));
  colour = mix(colour, srgb(30, 28, 26), max(crack, hole.mul(0.9)));
  colour = colour.mul(float(1).sub(seep.mul(0.45)));
  // The gap: gone from the breach's point outward (the crest's middle stretch only), with a ragged edge.
  const opened = since.mul(WIDEN).add(6), rag = mx_noise_float(vec3(s.div(4), y.div(4), 29)).mul(5);
  const middle = smoothstep(float(length * (0.5 - GAP_REACH)), float(length * (0.5 - GAP_REACH) + 6), s).mul(smoothstep(float(length * (0.5 + GAP_REACH)), float(length * (0.5 + GAP_REACH) - 6), s));
  material.colorNode = Fn(() => {
    If(since.greaterThan(0).and(middle.greaterThan(0.5)).and(abs(s.sub(gapAt)).add(rag).lessThan(opened)), () => { Discard(); });
    return colour;
  })();
  material.roughnessNode = mix(float(0.92), float(0.35), seep);
  // The stones' worn arrises and the sunk joints, as a bump (the face lit stone by stone).
  const height = float(1).sub(bevel.mul(0.5)).sub(mortar.mul(0.5)).sub(hole.mul(0.8));
  material.normalNode = transformNormalToView(normalize(normalWorld.add(vec3(dFdx(height), float(0), dFdy(height)).mul(-1.5))));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'dam face';
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return {
    mesh,
    /** The dam's wear (0 to 1), its breach (the time since it, s, and where along the crest the gap opens from: the point
     * nearest `at`) and the heavy hits near it (each along the crest, m, its height, m, and its weight). */
    update(damage: number, breach: { since: number; along: number } | null, near: readonly { along: number; z: number; weight: number }[]): void {
      wear.value = damage;
      since.value = breach ? breach.since : -1e6;
      gapAt.value = breach ? breach.along : 0;
      for (let k = 0; k < HITS; k++) { const h = near[k]; hits[k]!.value.set(h ? h.along : 0, h ? h.z : 0, h ? h.weight : 0, 0); }
    },
    /** Freed with the view. */
    dispose(): void { scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
