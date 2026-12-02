/**
 * A pontoon bridge on a crossing made for the game (in the strike video game; the owner, 2026-12-02: "Invented near
 * crossing", BRIDGE's pontoons on the old Herrenfähre's line, #393's `link`): grey military pontoon bays along the
 * line where it is over water, each a deck with kerbs on a darker hull, sitting on the water and rocking gently by the
 * battle's time (still when paused, the same in a replay), and a ramp on each bank from the road's end down to the
 * first bay. There from the battle's start, so the player sees where the detour goes before the bridge falls.
 *
 * @module
 */

import * as THREE from 'three/webgpu';

/** A bay: its length along the line, its width, its deck's thickness, how far its deck stands above the water and the
 * gap between bays, m;
 * its hull's depth; and its rocking (its rise, m, its roll and pitch, rad, and their period, s). */
export const BAY = { length: 6.8, width: 8, deck: 0.35, freeboard: 0.6, seam: 0.35, hull: 0.9, rise: 0.06, roll: 0.012, pitch: 0.008, period: 4.2 } as const;

/** The ramps: their width, m, how far each runs onto the bank past the water's edge, m, and the farthest a road's end
 * on the bank may be for the ramp to run to it, m. */
export const RAMP = { width: 7, onto: 9, most: 45 } as const;

/** A crossing's line, m (the area's frame: x east, y north), bank to bank. */
export type Link = readonly (readonly [number, number])[];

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

/** A bay's geometry (three's axes, its length along x, centred, its deck's top at 0): the deck, its two kerbs and the
 * hull under it, narrower at the keel. */
function bayGeometry(): THREE.BufferGeometry {
  const deck = new THREE.BoxGeometry(BAY.length - BAY.seam, BAY.deck, BAY.width).translate(0, -BAY.deck / 2, 0);
  const kerb = (side: number) => new THREE.BoxGeometry(BAY.length - BAY.seam, 0.35, 0.35).translate(0, 0.12, side * (BAY.width / 2 - 0.15));
  // (The hull: a box whose bottom is drawn in, a trapezoid in section.)
  const hull = new THREE.BoxGeometry(BAY.length - 0.3, BAY.hull, BAY.width - 0.6).translate(0, -BAY.deck - BAY.hull / 2, 0);
  const pos = hull.getAttribute('position');
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -BAY.deck - BAY.hull / 2) pos.setZ(i, pos.getZ(i) * 0.82);
  hull.computeVertexNormals();
  const parts = [deck, kerb(1), kerb(-1), hull].map(g => g.toNonIndexed());
  const out = new THREE.BufferGeometry(), n = parts.reduce((s, g) => s + g.getAttribute('position').count, 0);
  const p = new Float32Array(3 * n), nm = new Float32Array(3 * n), shade = new Float32Array(n);
  let o = 0;
  parts.forEach((g, k) => {
    const gp = g.getAttribute('position'), gn = g.getAttribute('normal');
    for (let i = 0; i < gp.count; i++, o++) { p.set([gp.getX(i), gp.getY(i), gp.getZ(i)], 3 * o); nm.set([gn.getX(i), gn.getY(i), gn.getZ(i)], 3 * o); shade[o] = k === 3 ? 0.45 : k === 0 ? 1 : 1.35; }
  });
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nm, 3));
  // (The hull darker than the deck, the kerbs between: a colour per vertex.)
  const c = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) c.set([shade[i]!, shade[i]!, shade[i]!], 3 * i);
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return out;
}

/** The military grey the bays and ramps are painted (linear). */
const GREY = new THREE.Color(0.075, 0.08, 0.072);

/** The pontoon bridges in `scene` on the ground `heightAt` (the drawn surface: the water's, over water). `sync` each
 * frame with the battle's crossings made for the game and its time. */
export function pontoonBridges(scene: THREE.Scene, heightAt: (x: number, y: number) => number, isWater: (x: number, y: number) => boolean) {
  const material = new THREE.MeshStandardNodeMaterial({ color: GREY, roughness: 0.85, metalness: 0.1, vertexColors: true });
  const group = new THREE.Group();
  group.name = 'pontoons';
  scene.add(group);
  let seen: readonly Link[] | null = null, bays: (BayPlace & { z: number })[] = [], mesh: THREE.InstancedMesh | null = null, lastT = Number.NaN;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  /** The bays posed at time `t`, s: each risen and rolled by its own phase. */
  const pose = (t: number) => {
    if (!mesh) return;
    bays.forEach((b, k) => {
      const w = (2 * Math.PI * t) / BAY.period + b.seed * 2 * Math.PI;
      e.set(Math.sin(w * 0.8 + 1.3) * BAY.roll, b.turn, Math.sin(w) * BAY.pitch);
      mesh!.setMatrixAt(k, m.compose(at.set(b.x, b.z + BAY.freeboard + Math.sin(w) * BAY.rise, -b.y), q.setFromEuler(e), one));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  const build = (links: readonly Link[]) => {
    for (const o of [...group.children]) { group.remove(o); (o as THREE.Mesh).geometry.dispose(); }
    bays = [];
    for (const link of links) {
      const laid = layBays(link, isWater);
      if (!laid.banks) continue;
      const water = laid.bays.map(b => ({ ...b, z: heightAt(b.x, b.y) }));
      bays.push(...water);
      // (A ramp on each bank: from the road's end on the bank down to the first bay's deck.)
      for (const [bank, bay] of [[laid.banks[0], water[0]!], [laid.banks[1], water[water.length - 1]!]] as const) {
        const dir = Math.sign((bay.x - bank[0]) * Math.cos(bay.turn) + (bay.y - bank[1]) * Math.sin(bay.turn)) || 1;
        const endX = bay.x - dir * Math.cos(bay.turn) * BAY.length / 2, endY = bay.y - dir * Math.sin(bay.turn) * BAY.length / 2;
        const top = new THREE.Vector3(bank[0], heightAt(bank[0], bank[1]) + 0.05, -bank[1]), foot = new THREE.Vector3(endX, bay.z + BAY.freeboard, -endY);
        const len = top.distanceTo(foot), ramp = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, RAMP.width).translate(0, -0.15, 0), material);
        ramp.position.copy(top).add(foot).multiplyScalar(0.5);
        ramp.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), foot.clone().sub(top).normalize());
        ramp.castShadow = ramp.receiveShadow = true;
        ramp.name = 'pontoon ramp';
        group.add(ramp);
      }
    }
    mesh = bays.length ? new THREE.InstancedMesh(bayGeometry(), material, bays.length) : null;
    if (mesh) { mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'pontoon bays'; group.add(mesh); pose(0); mesh.computeBoundingSphere(); }
    lastT = Number.NaN;
  };
  return {
    group,
    /** This frame's crossings made for the game (built when they change) and the battle's time, s. */
    sync(links: readonly Link[] | undefined, time: number) {
      if ((links ?? null) !== seen) { seen = links ?? null; build(links ?? []); }
      if (mesh && time !== lastT) { lastT = time; pose(time); }
    },
    dispose() { for (const o of group.children) (o as THREE.Mesh).geometry.dispose(); material.dispose(); scene.remove(group); },
  };
}
