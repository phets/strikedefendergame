/**
 * The player's position drawn as a defended place, not a symbol (the owner, 2026-11-26: "The player's positions need to
 * be more diegetically highlighted - a blue ring is not AAA level"; the proposal in the side notes,
 * strikedefendergame-diegetic-symbols-proposal.md). Read in a second from 424 m and from 1,500 m (the lead's bar, as
 * the find test's): where it is, how much hold is left, where the enemy breaks in. So the big things carry it, bigger
 * than life:
 *
 * - **the command post** at its middle: a mast taller than the roofs with the player's big blue flag flying downwind,
 *   and signal smoke drifting off it, found from kilometres away. **The flag's height on the mast is the hold left**
 *   (at the top when full, half-way when hurt, near the roofs when nearly lost), and **the smoke's colour** goes from
 *   blue through grey to black as it drains; a ring of sandbags and two camouflage nets at its foot;
 * - **a roadblock** where each road crosses the position's edge (where the enemy comes in): a tall pole with a blue
 *   pennant, a red and white barrier across the road on two piles of sandbags, a horseshoe of sandbags facing out;
 * - **overrun**: as the hold drains, one roadblock after another falls (the one nearest the enemy inside): its pennant
 *   gone, its bags thrown down and dark, its barrier down, burning (smoke.ts's wreck fire), and **a black smoke column
 *   standing over it for good**, so where the enemy broke in is seen from afar;
 * - **enemy inside**: the roadblocks still standing fire tracer at them (flightFx.ts's tracer);
 * - **lost**: the flag comes down the mast, the smoke turns to a black column and the command post burns.
 *
 * Real sizes are a few pixels from the play camera (about 1.4 m a pixel at 424 m, 5 at 1,500 m), so, as the units' pins
 * (unitMarkers.ts), the flag and its mast, and each pennant and its pole, keep a least size on the screen (FLAG_PX,
 * PENNANT_PX): grown from their foot when the camera is far; and the smoke grows with the distance too (SMOKE_M_PX). The
 * growing stops at about 1,600 m (FAR_M_PX): farther they shrink with the village.
 *
 * The mast, the pennants and the blue smoke are the held position's own kit (prepared spots for our units, later, have
 * none of them). Which roadblock falls is the picture's choice; the rules decide only the hold (src/rules/step.ts).
 * One instanced draw each for the bags, barriers, pennant poles, pennants and nets, and one each for the mast and flag.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { color, cos, float, fract, mix, positionLocal, sin, step, time, uv, vec3 } from 'three/tsl';
import type { Road } from '../../area/area';
import type { PositionPose, UnitPose, Xyz } from '../view';
import { WIND } from './smokeTuning';
import type { Signal } from './smokeTypes';
import type { HeightFn, MetresPerPx } from '../types';

/** The roadblocks' things over life size (more than the vehicles' 1.5: they must read from 424 m). */
const SCALE = 2.5;
/** A sandbag's length, height and depth, m. */
const BAG = { wM: 0.75 * SCALE, hM: 0.3 * SCALE, dM: 0.45 * SCALE } as const;
/** A roadblock's horseshoe: its radius, m, its bags a layer and its layers; and its barrier's height over the road, m. */
const NEST = { radiusM: 2.6 * SCALE, bags: 9, layers: 2, poleM: 1.1 * SCALE } as const;
/** The ring round the mast's foot: radius, m, bags a layer, layers. */
const RING = { radiusM: 11, bags: 30, layers: 2 } as const;
/** The mast's height and the flag's size, m; the flag's middle at the hold's end, m over the ground: half-mast, still
 * flying above the roofs (a position nearly lost is still the player's). */
const MAST_M = 36, FLAG = { wM: 15, hM: 9.5 } as const, FLAG_LOW_M = 18;
/** A roadblock's pennant pole's height, m, and its pennant's size over the flag's. */
const PENNANT = { poleM: 14, size: 0.42 } as const;
/** The camouflage nets over the post's vehicles: their size over the net's (bigger than life: the near view's place to
 * look at). */
const NET_SCALE = 2;
/** The least width on the screen, px, of the flag and of a pennant; the most either grows over its life size (the lead,
 * 2026-11-26: at 90 px the masts stood as tall as the church from the far play camera, and several positions are
 * coming); the metres a pixel beyond which the smoke grows. */
const FLAG_PX = 56, PENNANT_PX = 30, MOST_GROWN = 2.2, SMOKE_M_PX = 1.2;
/** The metres a pixel covers beyond which nothing grows more (about 1,600 m from the play camera): the least sizes
 * help the near and 1,500 m views, and farther the kit shrinks with the distance like the village under it (the lead:
 * from 3 km the pennants and flags stacked into a blue wall). */
const FAR_M_PX = 0.95;
/** The metres a pixel covers at a point, as the least sizes count it (no more than FAR_M_PX). */
const capped = (m: number) => Math.min(m, FAR_M_PX);
/** Road crossings closer than this, m, make one roadblock. */
const MERGE_M = 25;
/** The most sandbags. */
const MAX_BAGS = 900;
/** The player's blue (the off-screen chip's, src/ui/position.ts). */
const BLUE = 0x3a7ad0;
/** The cloths' own light over their colour (their blue holds in the shade and the haze). */
const GLOW = 0.3;
/** The signal smoke's colour (linear) with the hold full, half and gone. */
const SMOKE = { full: [0.07, 0.16, 0.5], half: [0.24, 0.25, 0.28], gone: [0.035, 0.03, 0.028] } as const;
/** A black column's (an overrun roadblock's, the lost post's, a fire at its foot) density and size over the signal
 * smoke's. */
const COLUMN = { density: 1.6, size: 1.5 } as const;
/** A roadblock fires at an enemy inside the position no farther than this, m; at most this many fire at once. */
const FIRE_REACH = 260, FIRING = 4;
/** The flag comes down over this long, s, once the position is lost. */
const LOWER_S = 6;
/** A sandbag's colour (linear), and an overrun one's. */
const BURLAP = [0.42, 0.36, 0.24] as const, BURNT = [0.07, 0.06, 0.05] as const;

/** A roadblock: where it stands (the road's crossing), the road's direction (rad, from east toward north) and width,
 * the nest's middle and the way out (rad), its bags (their indices), its index, and whether it is overrun. */
interface Block { x: number; y: number; along: number; width: number; nest: { x: number; y: number }; out: number; bags: number[]; index: number; isFallen: boolean }

/** Where each road crosses the circle (`c`, `r`): the point, the road's direction (rad) and its width; crossings closer
 * than MERGE_M made one. */
export function roadCrossings(roads: readonly Road[], c: { x: number; y: number }, r: number): { x: number; y: number; along: number; width: number }[] {
  const out: { x: number; y: number; along: number; width: number }[] = [];
  for (const road of roads) {
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, ay] = road.pts[i - 1]!, [bx, by] = road.pts[i]!, dx = bx - ax, dy = by - ay, fx = ax - c.x, fy = ay - c.y;
      const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), d = b * b - 4 * a * (fx * fx + fy * fy - r * r);
      if (a === 0 || d < 0) continue;
      for (const sign of [-1, 1]) {
        const t = (-b + sign * Math.sqrt(d)) / (2 * a);
        if (t < 0 || t > 1) continue;
        const x = ax + t * dx, y = ay + t * dy;
        if (out.some(o => Math.hypot(o.x - x, o.y - y) < MERGE_M)) continue;
        out.push({ x, y, along: Math.atan2(dy, dx), width: road.width });
      }
    }
  }
  return out;
}

/** How many of `n` roadblocks are overrun with `hold` (0 to 1) of the hold left: none at full hold, all once lost. */
export function fallenCount(n: number, hold: number): number {
  if (hold <= 0) return n;
  return Math.min(n - 1, Math.max(0, Math.floor((1 - hold) * n)));
}

/** The signal smoke's colour with `hold` (0 to 1) left, into `out`: blue when full, grey at half, black at none. */
export function smokeColour(hold: number, out: number[]): number[] {
  const h = Math.max(0, Math.min(1, hold));
  const [a, b, f] = h >= 0.5 ? [SMOKE.half, SMOKE.full, (h - 0.5) * 2] : [SMOKE.gone, SMOKE.half, h * 2];
  for (let k = 0; k < 3; k++) out[k] = a[k]! + (b[k]! - a[k]!) * f;
  return out;
}

/** The flag's middle over the ground, m, with `hold` (0 to 1) left: at the mast's top when full, FLAG_LOW_M at none. */
export function flagHeight(hold: number): number {
  const top = MAST_M - FLAG.hM / 2 - 0.3;
  return FLAG_LOW_M + (top - FLAG_LOW_M) * Math.max(0, Math.min(1, hold));
}

/** The flag's cloth: flying from its hoist along local x, waving (its cloth moved and shaded in the shader), a white
 * band at the hoist. */
function createFlagMaterial(): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
  const along = positionLocal.x.div(FLAG.wM), phase = positionLocal.x.mul(0.45).sub(time.mul(3.6));
  const wave = sin(phase).add(sin(phase.mul(2.3).add(1.7)).mul(0.3)).mul(along);
  material.positionNode = positionLocal.add(vec3(along.mul(along).mul(-1.2), wave.mul(0.12), wave));
  material.colorNode = mix(color(BLUE), vec3(0.85, 0.86, 0.88), step(uv().x, float(0.1))).mul(cos(phase).mul(0.32).add(0.78));
  // (A little of its own light, so its blue holds in the shade and the haze.)
  material.emissiveNode = material.colorNode.mul(GLOW);
  return material;
}

/** An instanced mesh of `count`, never culled (its instances spread over the position), none drawn yet. */
function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, isShadowed: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = isShadowed;
  mesh.count = 0;
  return mesh;
}

/** The position's things: added to `scene`, shown from the first snapshot with a position; `surfaceAt` the drawn
 * ground, `roads` the area's. */
export function createCommandPost(scene: THREE.Scene, surfaceAt: HeightFn, roads: readonly Road[]) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  // The sandbags: soft pillows, each its own shade (the colours there from the start: a colour attribute added later
  // would build the shader again in play, a freeze).
  const bagGeometry = new THREE.SphereGeometry(0.5, 8, 5), bagMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const bags = instanced(bagGeometry, bagMaterial, MAX_BAGS, true);
  bags.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BAGS * 3).fill(0.4), 3);
  // The barriers: red and white bands.
  const poleGeometry = new THREE.CylinderGeometry(0.09 * SCALE, 0.09 * SCALE, 1, 6).rotateZ(Math.PI / 2), poleMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  poleMaterial.colorNode = mix(vec3(0.8, 0.78, 0.74), vec3(0.62, 0.04, 0.03), step(0.5, fract(uv().y.mul(7))));
  const poles = instanced(poleGeometry, poleMaterial, 64, true);
  // The mast and its flag; the roadblocks' pennant poles and pennants (the flag's cloth, smaller); the nets.
  const mastMaterial = new THREE.MeshStandardNodeMaterial({ color: 0xd8dce0, roughness: 0.5, metalness: 0.4 });
  const mastGeometry = new THREE.CylinderGeometry(0.35, 0.55, MAST_M, 8).translate(0, MAST_M / 2, 0), mast = new THREE.Mesh(mastGeometry, mastMaterial);
  mast.castShadow = true;
  const flagGeometry = new THREE.PlaneGeometry(FLAG.wM, FLAG.hM, 16, 8).translate(FLAG.wM / 2, 0, 0), flagMaterial = createFlagMaterial();
  const flag = new THREE.Mesh(flagGeometry, flagMaterial);
  const downwind = Math.atan2(WIND[1], WIND[0]);
  flag.rotation.y = downwind;
  // (The mast and flag together, grown from the mast's foot when the camera is far.)
  const pole = new THREE.Group();
  pole.add(mast, flag);
  const staffGeometry = new THREE.CylinderGeometry(0.3, 0.42, PENNANT.poleM, 8).translate(0, PENNANT.poleM / 2, 0);
  // (The staffs' own material: one shared with a plain mesh is built without the instances' placement. The pennants are
  // plain meshes, one each, so their cloth waves as the flag's: a moved cloth, positionNode, loses the instances'
  // placement too.)
  const staffMaterial = mastMaterial.clone(), pennantMaterial = createFlagMaterial();
  const staffs = instanced(staffGeometry, staffMaterial, 64, true), pennantGroup = new THREE.Group();
  let pennants: THREE.Mesh[] = [];
  const netGeometry = new THREE.ConeGeometry(5.5 * NET_SCALE, 2.8 * NET_SCALE, 6).translate(0, 1.4 * NET_SCALE, 0), netMaterial = new THREE.MeshStandardNodeMaterial({ color: 0x3d4a2a, roughness: 1, flatShading: true });
  const nets = instanced(netGeometry, netMaterial, 2, true);
  group.add(bags, poles, pole, staffs, pennantGroup, nets);

  let built: PositionPose | null = null, blocks: Block[] = [], lostAt: number | null = null, nBags = 0;
  const fire: { from: Xyz; to: Xyz }[] = [], signals: Signal[] = [], smokeNow: number[] = [...SMOKE.full];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), colour = new THREE.Color();
  const pool = Array.from({ length: FIRING }, () => ({ from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } }));

  /** Places sandbag `k` at (x, y) on the ground, `level` bags up, its length along `yaw` (rad, from east toward north),
   * or thrown down. */
  const bag = (k: number, x: number, y: number, level: number, yaw: number, isDown: boolean) => {
    const g = surfaceAt(x, y), lift = isDown ? 0.35 * BAG.hM : (level + 0.5) * BAG.hM * 0.92;
    e.set(isDown ? 0.4 * Math.sin(k * 3.1) : 0, yaw, isDown ? 0.3 * Math.cos(k * 1.7) : 0, 'YXZ');
    bags.setMatrixAt(k, m.compose(p.set(x, g + lift, -y), q.setFromEuler(e), s.set(BAG.wM, BAG.hM * (isDown ? 0.7 : 1), BAG.dM)));
    const v = 0.85 + 0.3 * (((k * 7919) % 97) / 97), c = isDown ? BURNT : BURLAP;
    bags.setColorAt(k, colour.setRGB(c[0] * v, c[1] * v, c[2] * v));
  };
  /** Lays a roadblock's horseshoe, barrier and pennant, standing or overrun. */
  const layBlock = (b: Block) => {
    let j = 0;
    for (let l = 0; l < NEST.layers; l++) {
      for (let i = 0; i < NEST.bags - l; i++) {
        const a = b.out + ((i + l * 0.5) / (NEST.bags - 1) - 0.5) * 2.7, r = NEST.radiusM + (b.isFallen ? Math.sin(i * 2.3) * 1.5 : 0);
        bag(b.bags[j++]!, b.nest.x + Math.cos(a) * r, b.nest.y + Math.sin(a) * r, b.isFallen ? 0 : l, a + Math.PI / 2, b.isFallen);
      }
    }
    const g = surfaceAt(b.x, b.y);
    e.set(0, b.along + Math.PI / 2 + (b.isFallen ? 0.7 : 0), b.isFallen ? 0.08 : 0, 'YXZ');
    poles.setMatrixAt(b.index, m.compose(p.set(b.x, g + (b.isFallen ? 0.2 : NEST.poleM), -b.y), q.setFromEuler(e), s.set(b.width + 2.5, 1, 1)));
  };
  /** Places a roadblock's pennant and its pole at the nest's back, grown `k` times from its foot (none once overrun). */
  const layPennant = (b: Block, k: number) => {
    const gn = surfaceAt(b.nest.x, b.nest.y), keep = b.isFallen ? 0 : k;
    staffs.setMatrixAt(b.index, m.compose(p.set(b.nest.x, gn, -b.nest.y), q.identity(), s.setScalar(keep)));
    const cloth = pennants[b.index]!;
    cloth.visible = keep > 0;
    cloth.position.set(b.nest.x, gn + (PENNANT.poleM - (FLAG.hM * PENNANT.size) / 2 - 0.2) * keep, -b.nest.y);
    cloth.scale.setScalar(PENNANT.size * Math.max(keep, 1e-3));
  };
  /** The roadblock at crossing `c` of the position `pos`, its bags from index nBags on. */
  const block = (pos: PositionPose, c: { x: number; y: number; along: number; width: number }, index: number): Block => {
    const out = Math.atan2(c.y - pos.y, c.x - pos.x), side = c.along + Math.PI / 2;
    // The nest on the road's shoulder, on the side turned more outward.
    const sign = Math.cos(side - out) >= 0 ? 1 : -1, off = c.width / 2 + NEST.radiusM + 1.5;
    const n = NEST.bags * NEST.layers - (NEST.layers * (NEST.layers - 1)) / 2, from = nBags;
    nBags += n;
    const b: Block = { ...c, nest: { x: c.x + Math.cos(side) * off * sign, y: c.y + Math.sin(side) * off * sign }, out, bags: Array.from({ length: n }, (_, i) => from + i), index, isFallen: false };
    // The barrier's two piles, either side of the road, three bags high.
    const half = c.width / 2 + 1;
    for (const sd of [-1, 1]) for (let l = 0; l < 3; l++) bag(nBags++, c.x + Math.cos(side) * half * sd, c.y + Math.sin(side) * half * sd, l, c.along + l * 0.6, false);
    layBlock(b);
    return b;
  };
  /** Builds the post for `pos`. */
  const build = (pos: PositionPose) => {
    built = { ...pos };
    nBags = 0;
    blocks = roadCrossings(roads, pos, pos.radius).map((c, k) => block(pos, c, k));
    pennantGroup.clear();
    pennants = blocks.map(() => { const cloth = new THREE.Mesh(flagGeometry, pennantMaterial); cloth.rotation.y = downwind; pennantGroup.add(cloth); return cloth; });
    // The ring round the mast's foot, with a gap to walk in.
    for (let l = 0; l < RING.layers; l++) {
      for (let i = 0; i < RING.bags; i++) {
        const a = ((i + l * 0.5) / RING.bags) * Math.PI * 1.8 + 0.5;
        bag(nBags++, pos.x + Math.cos(a) * RING.radiusM, pos.y + Math.sin(a) * RING.radiusM, l, a + Math.PI / 2, false);
      }
    }
    pole.position.set(pos.x, surfaceAt(pos.x, pos.y), -pos.y);
    for (const [k, dx, dy, yaw] of [[0, 22, -12, 0.4], [1, -20, 16, 1.2]] as const) {
      const x = pos.x + dx, y = pos.y + dy;
      nets.setMatrixAt(k, m.compose(p.set(x, surfaceAt(x, y), -y), q.setFromAxisAngle(up, yaw), s.set(1, 1, 0.75)));
    }
    bags.count = nBags;
    poles.count = staffs.count = blocks.length;
    nets.count = 2;
    for (const o of [bags, poles, nets, staffs]) o.instanceMatrix.needsUpdate = true;
    bags.instanceColor!.needsUpdate = true;
    lostAt = null;
    signals.length = 0;
    signals.push({ x: pos.x + 3, y: pos.y + 2, colour: smokeNow });
    group.visible = true;
  };
  /** Overruns the standing roadblock nearest an enemy vehicle in or near the position (else the first standing): it is
   * thrown down, and a black column stands over it with a fire at its foot. */
  const overrun = (pos: PositionPose, units: readonly UnitPose[]) => {
    let best: Block | null = null, bestD = Infinity;
    for (const b of blocks) {
      if (b.isFallen) continue;
      for (const u of units) {
        if (u.health <= 0 || Math.hypot(u.x - pos.x, u.y - pos.y) > pos.radius * 1.3) continue;
        const d = Math.hypot(u.x - b.x, u.y - b.y);
        if (d < bestD) { bestD = d; best = b; }
      }
    }
    best ??= blocks.find(b => !b.isFallen) ?? null;
    if (!best) return;
    best.isFallen = true;
    layBlock(best);
    signals.push({ x: best.nest.x, y: best.nest.y, colour: SMOKE.gone, ...COLUMN, isBurning: true });
    for (const o of [bags, poles, staffs]) o.instanceMatrix.needsUpdate = true;
    bags.instanceColor!.needsUpdate = true;
  };
  /** The standing roadblocks' fire at the enemy inside, into `fire`. */
  const aim = (pos: PositionPose, units: readonly UnitPose[]) => {
    fire.length = 0;
    if (pos.inside <= 0) return;
    for (const b of blocks) {
      if (b.isFallen || fire.length >= FIRING) continue;
      let target: UnitPose | null = null, best = FIRE_REACH;
      for (const u of units) {
        if (u.health <= 0 || Math.hypot(u.x - pos.x, u.y - pos.y) > pos.radius) continue;
        const d = Math.hypot(u.x - b.nest.x, u.y - b.nest.y);
        if (d < best) { best = d; target = u; }
      }
      if (!target) continue;
      const f = pool[fire.length]!;
      Object.assign(f.from, { x: b.nest.x, y: b.nest.y, z: surfaceAt(b.nest.x, b.nest.y) + 2 });
      Object.assign(f.to, { x: target.x, y: target.y, z: target.z + 1.5 });
      fire.push(f);
    }
  };

  return {
    /** The roadblocks' tracer this frame (flightFx.ts draws them as the guns' fire). */
    fire: fire as readonly { from: Xyz; to: Xyz }[],
    /** The signal smoke (its colour the hold) and the overrun roadblocks' black columns, burning at their feet (smoke.ts). */
    signals: signals as readonly Signal[],
    /** The roadblocks: how many, how many overrun, and the bags (for the measure). */
    stats: () => ({ blocks: blocks.length, fallen: blocks.filter(b => b.isFallen).length, bags: nBags }),
    /** The post as `pos` stands at game time `t`, the vehicles `units` round it; `metresPerPx` the metres a screen pixel covers at
     * a point (the least sizes on the screen). */
    update(pos: PositionPose | undefined, units: readonly UnitPose[], t: number, metresPerPx: MetresPerPx) {
      if (!pos) { group.visible = false; fire.length = 0; signals.length = 0; return; }
      if (!built || built.x !== pos.x || built.y !== pos.y || built.radius !== pos.radius) build(pos);
      const want = fallenCount(blocks.length, pos.hold);
      for (let k = blocks.filter(b => b.isFallen).length; k < want; k++) overrun(pos, units);
      aim(pos, units);
      const isLost = pos.hold <= 0;
      if (isLost && lostAt === null) lostAt = t;
      // The flag's height on the mast is the hold left; once lost it comes down and is gone. Both keep their least size.
      const down = lostAt === null ? 0 : Math.min(1, (t - lostAt) / LOWER_S), g = surfaceAt(pos.x, pos.y), atPost = capped(metresPerPx(pos.x, pos.y, g));
      pole.scale.setScalar(THREE.MathUtils.clamp((FLAG_PX * atPost) / FLAG.wM, 1, MOST_GROWN));
      flag.position.set(0, flagHeight(pos.hold) * (1 - down) + (FLAG.hM / 2) * down, 0);
      flag.visible = down < 1;
      for (const b of blocks) layPennant(b, THREE.MathUtils.clamp((PENNANT_PX * capped(metresPerPx(b.nest.x, b.nest.y, g))) / (FLAG.wM * PENNANT.size), 1, MOST_GROWN));
      staffs.instanceMatrix.needsUpdate = true;
      // The smoke's colour the hold left: blue, grey, black (a column like the roadblocks' once lost); larger from afar.
      smokeColour(pos.hold, smokeNow);
      const post = signals[0]!;
      post.density = isLost ? COLUMN.density : 1;
      post.isBurning = isLost;
      post.size = (isLost ? COLUMN.size : 1) * Math.max(1, atPost / SMOKE_M_PX);
      for (let k = 1; k < signals.length; k++) signals[k]!.size = COLUMN.size * Math.max(1, capped(metresPerPx(signals[k]!.x, signals[k]!.y, g)) / SMOKE_M_PX);
    },
    dispose() {
      scene.remove(group);
      for (const o of [bagGeometry, poleGeometry, mastGeometry, flagGeometry, staffGeometry, netGeometry]) o.dispose();
      for (const o of [bagMaterial, poleMaterial, mastMaterial, flagMaterial, staffMaterial, pennantMaterial, netMaterial]) o.dispose();
      for (const o of [bags, poles, staffs, nets]) o.dispose();
    },
  };
}
