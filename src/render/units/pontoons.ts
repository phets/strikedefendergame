/**
 * A pontoon bridge on a crossing made for the game (in the strike video game; the owner, 2026-12-02: "Invented near
 * crossing", BRIDGE's pontoons on the old Herrenfähre's line, #393's `link`): grey military pontoon bays along the
 * line where it is over water (a military ribbon bridge's: pontoonParts.ts), sitting on the water and rocking gently by
 * the battle's time (still when paused, the same in a replay), foam along their upstream side, a ramp on each bank
 * from the road's end down to the first bay, and engineers' matting at its head; any building standing on a landing
 * is left out of the village (lookView.ts). There from the battle's start, so the player sees where the detour goes
 * before the bridge falls (the lead's review of #396, 2026-12-02: the landings, the detail, the water).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, mx_noise_float, positionWorld, smoothstep, uniform, vec2 } from 'three/tsl';
import { BAY, bayGeometry, foamGeometry, mattingGeometry } from './pontoonParts';

export { BAY } from './pontoonParts';


/** The ramps: their width, m, how far each runs onto the bank past the water's edge, m, and the farthest a road's end
 * on the bank may be for the ramp to run to it, m. */
export const RAMP = { width: 7, onto: 9, most: 45 } as const;

/** A crossing's line, m (the area's frame: x east, y north), bank to bank. */
export type Link = readonly (readonly [number, number])[];

/** A crossing made for the game as the picture is given it: its line, and a point upstream of it (the fallen bridge's
 * middle: the river flows from it to the crossing), for its foam and anchor cables. */
export interface Crossing { line: Link; upstream?: readonly [number, number] }

/** A place a ramp meets its bank (x, y, m) and its reach, m: nothing may stand there. */
export interface Landing { x: number; y: number; r: number }

/** A bay's place: its middle (x, y), its turn (rad, from east), and its seed for the rocking. */
export interface BayPlace { x: number; y: number; turn: number; seed: number }

/** The bays along `link` (one every BAY.length, their middles over water by `isWater`), and the line's last land point
 * at each end (where each ramp starts: the bank's road end, the line's own end, when it is within RAMP.most of the
 * water, or else RAMP.onto onto the bank). */
export function layBays(link: Link, isWater: (x: number, y: number) => boolean): { bays: BayPlace[]; banks: [readonly [number, number], readonly [number, number]] | null } {
  const lengths = link.slice(1).map((p, k) => Math.hypot(p[0] - link[k]![0], p[1] - link[k]![1])), total = lengths.reduce((a, b) => a + b, 0);
  const at = (d: number): { x: number; y: number; turn: number } => {
    let k = 0;
    while (k < lengths.length - 1 && d > lengths[k]!) d -= lengths[k++]!;
    const a = link[k]!, b = link[k + 1]!, f = Math.min(1, d / (lengths[k]! || 1));
    return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  };
  const bays: BayPlace[] = [];
  let first = -1, last = -1;
  for (let d = BAY.length / 2, k = 0; d < total; d += BAY.length, k++) {
    const p = at(d);
    if (!isWater(p.x, p.y)) continue;
    if (first < 0) first = d;
    last = d;
    bays.push({ ...p, seed: k * 0.6180339 % 1 });
  }
  if (!bays.length) return { bays, banks: null };
  // (The line's ends are the roads' ends on the banks: the ramps run to them, or RAMP.onto past the water if they are
  // farther.)
  const a = at(Math.max(0, first - BAY.length / 2 - RAMP.onto)), b = at(Math.min(total, last + BAY.length / 2 + RAMP.onto));
  const near = (p: { x: number; y: number }, end: readonly [number, number], d: number) => (d <= RAMP.most ? end : [p.x, p.y] as const);
  return { bays, banks: [near(a, link[0]!, first - BAY.length / 2), near(b, link[link.length - 1]!, total - last - BAY.length / 2)] };
}

/** The military grey the bays and ramps are painted, and the matting's olive brown (linear). */
const GREY = new THREE.Color(0.075, 0.08, 0.072), MATTING = new THREE.Color(0.07, 0.065, 0.045);

/** A bay as placed: its place, the water's height there, and whether it carries bows and a cable. */
type Placed = BayPlace & { z: number; isBowed: boolean };

/** The bays of crossing `c`, turned so their +z faces upstream; its ramps' and matting's meshes; and its landings. */
function layCrossing(c: Crossing, heightAt: (x: number, y: number) => number, isWater: (x: number, y: number) => boolean, paint: { grey: THREE.Material; mat: THREE.Material }) {
  const laid = layBays(c.line, isWater), out = { bays: [] as Placed[], meshes: [] as THREE.Mesh[], landings: [] as Landing[] };
  if (!laid.banks) return out;
  out.bays = laid.bays.map((b, k) => {
    // (A bay's +z is the right of its line, (sin, −cos) in the area's frame: turned half round if upstream is left.)
    const up = c.upstream, isLeft = up ? (up[0] - b.x) * Math.sin(b.turn) - (up[1] - b.y) * Math.cos(b.turn) < 0 : false;
    return { ...b, turn: b.turn + (isLeft ? Math.PI : 0), z: heightAt(b.x, b.y), isBowed: k % 2 === 0 };
  });
  for (const [bank, bay] of [[laid.banks[0], out.bays[0]!], [laid.banks[1], out.bays[out.bays.length - 1]!]] as const) out.meshes.push(...landing(bank, bay, heightAt, paint, out.landings));
  return out;
}

/** A ramp from `bank` (the road's end) down to `bay`'s deck, and the matting at its head; its landings added to
 * `landings`. */
function landing(bank: readonly [number, number], bay: Placed, heightAt: (x: number, y: number) => number, paint: { grey: THREE.Material; mat: THREE.Material }, landings: Landing[]): THREE.Mesh[] {
  const ux = Math.cos(bay.turn), uy = Math.sin(bay.turn), dir = Math.sign((bay.x - bank[0]) * ux + (bay.y - bank[1]) * uy) || 1;
  const endX = bay.x - dir * ux * BAY.length / 2, endY = bay.y - dir * uy * BAY.length / 2;
  const top = new THREE.Vector3(bank[0], heightAt(bank[0], bank[1]) + 0.1, -bank[1]), foot = new THREE.Vector3(endX, bay.z + BAY.freeboard, -endY);
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(top.distanceTo(foot), 0.3, RAMP.width).translate(0, -0.15, 0), paint.grey);
  ramp.position.copy(top).add(foot).multiplyScalar(0.5);
  ramp.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), foot.clone().sub(top).normalize());
  ramp.castShadow = ramp.receiveShadow = true;
  ramp.name = 'pontoon ramp';
  // (The matting at its head, centred on the road's end: the ramp's top and the road's end on one laid track.)
  const mat = new THREE.Mesh(mattingGeometry(bank[0], bank[1], bay.turn, heightAt), paint.mat);
  mat.receiveShadow = true;
  mat.name = 'pontoon matting';
  landings.push({ x: bank[0], y: bank[1], r: 8 }, { x: (bank[0] + endX) / 2, y: (bank[1] + endY) / 2, r: RAMP.width / 2 + 1 });
  return [ramp, mat];
}

/** The foam's material: broken streaks drifting with the battle's time `flow` (s), thinning in long patches. */
function foamMaterial(flow: THREE.Node<'float'>): THREE.Material {
  const foam = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0.75, 0.78, 0.78), transparent: true, depthWrite: false });
  const at = vec2(positionWorld.x, positionWorld.z), streaks = smoothstep(0.1, 0.55, mx_noise_float(at.mul(0.6).add(flow.mul(0.4))));
  foam.opacityNode = streaks.mul(0.55).mul(float(1).sub(smoothstep(0.2, 0.8, mx_noise_float(at.mul(0.15))))).add(0.08);
  return foam;
}

/** The pontoon bridges in `scene` on the ground `heightAt` (the drawn surface: the water's, over water). `sync` each
 * frame with the battle's crossings made for the game and its time; `onLandings` is told where the ramps meet the
 * banks when they are built. */
export function pontoonBridges(scene: THREE.Scene, heightAt: (x: number, y: number) => number, isWater: (x: number, y: number) => boolean, onLandings: (l: readonly Landing[]) => void = () => undefined) {
  const grey = new THREE.MeshStandardNodeMaterial({ color: GREY, roughness: 0.85, metalness: 0.1, vertexColors: true });
  const mat = new THREE.MeshStandardNodeMaterial({ color: MATTING, roughness: 1, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
  const flow = uniform(0), foam = foamMaterial(flow);
  const group = new THREE.Group();
  group.name = 'pontoons';
  scene.add(group);
  let seen: readonly Crossing[] | null = null, kinds: { mesh: THREE.InstancedMesh; bays: Placed[] }[] = [], lastT = Number.NaN;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  /** The bays posed at time `t`, s: each risen and rolled by its own phase, its foam with it. */
  const pose = (t: number) => {
    flow.value = t;
    for (const { mesh, bays } of kinds) {
      bays.forEach((b, k) => {
        const w = (2 * Math.PI * t) / BAY.period + b.seed * 2 * Math.PI;
        e.set(Math.sin(w * 0.8 + 1.3) * BAY.roll, b.turn, Math.sin(w) * BAY.pitch);
        mesh.setMatrixAt(k, m.compose(at.set(b.x, b.z + BAY.freeboard + Math.sin(w) * BAY.rise, -b.y), q.setFromEuler(e), one));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  /** One instanced mesh of `geometry` in `material` for `bays`. */
  const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, bays: Placed[]) => {
    const mesh = new THREE.InstancedMesh(geometry, material, bays.length);
    mesh.castShadow = mesh.receiveShadow = material !== foam;
    mesh.name = material === foam ? 'pontoon foam' : 'pontoon bays';
    group.add(mesh);
    return { mesh, bays };
  };
  const build = (crossings: readonly Crossing[]) => {
    for (const o of [...group.children]) { group.remove(o); (o as THREE.Mesh).geometry.dispose(); }
    const laid = crossings.map(c => layCrossing(c, heightAt, isWater, { grey, mat })), bays = laid.flatMap(l => l.bays);
    if (laid.length) group.add(...laid.flatMap(l => l.meshes));
    const bowed = bays.filter(b => b.isBowed), plain = bays.filter(b => !b.isBowed);
    kinds = [];
    if (bowed.length) kinds.push(instanced(bayGeometry(true), grey, bowed));
    if (plain.length) kinds.push(instanced(bayGeometry(false), grey, plain));
    if (bays.length) kinds.push(instanced(foamGeometry(), foam, bays));
    pose(0);
    for (const { mesh } of kinds) mesh.computeBoundingSphere();
    lastT = Number.NaN;
    onLandings(laid.flatMap(l => l.landings));
  };
  return {
    group,
    /** This frame's crossings made for the game (built when they change) and the battle's time, s. */
    sync(crossings: readonly Crossing[] | undefined, time: number) {
      if ((crossings ?? null) !== seen) { seen = crossings ?? null; build(crossings ?? []); }
      if (kinds.length && time !== lastT) { lastT = time; pose(time); }
    },
    dispose() { for (const o of group.children) (o as THREE.Mesh).geometry.dispose(); for (const x of [grey, mat, foam]) x.dispose(); scene.remove(group); },
  };
}
