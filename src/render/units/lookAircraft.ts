/**
 * The aircraft in the world on the look (the lead: "the real aircraft model in place of the arrowhead in the main
 * view too ... so the window and the world show the same aircraft"): 3D MODELS' A-10 (packed/aircraft/a10.glb), with a
 * pale blue rim, at each
 * AircraftPose, its level by its size on the screen, drawn at the houses' and vehicles' 1.5 and never smaller than
 * LEAST_PX nor larger than MOST_PX on the screen (so it is found from the play view and never hides the target);
 * banking into its turns, nose down when it falls; flying on and climbing away after its pass (EGRESS); its spent
 * stores hidden (the hud's rounds). The drop line and the
 * ground shadow stay the stand-in's (src/render/standin/aircraft.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { float, normalView, positionViewDirection, vec3 } from 'three/tsl';
import { gltfLoader } from '../look/ktx2';
import type { AircraftPose, Snapshot } from '../view';

/** The drawn size over the real aircraft's; the least and most length on the screen, px. */
const SCALE = 1.5, LEAST_PX = 45, MOST_PX = 60;
/** The length on the screen from which the near level is drawn, and under which the far one, px. */
const LEVEL_PX = { near: 140, far: 40 } as const;
/** Flying on after its pass: for how long, s, and its climb (m up per m along). */
export const EGRESS = { s: 25, climb: 0.22 } as const;
/** The most aircraft drawn at once. */
const MAX = 8;

/** The aircraft layer: added to `scene` on camera layer `layer`, updated each frame. */
export async function lookAircraft(scene: THREE.Scene, url: string, layer: number) {
  const gltf = await gltfLoader().loadAsync(url), source = gltf.scene;
  // Its materials with a pale blue rim (the aircraft's own colour, the overlay's edge chip's): dark camouflage over dark
  // woods was hard to find from the play view.
  const rimmed = new Map<THREE.Material, THREE.Material>();
  source.traverse(o => {
    const m = o as THREE.Mesh, src = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || src.name === 'a10_muzzle_flash') return;
    if (!rimmed.has(src)) {
      const mat = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: src.aoMap });
      mat.emissiveNode = vec3(0.55, 0.75, 0.95).mul(float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2).mul(1.4));
      rimmed.set(src, mat);
    }
    m.material = rimmed.get(src)!;
  });
  const real = ((source.children[0]?.userData as { size?: { length: number } }).size?.length) ?? 16.26;
  /** One aircraft's model: its levels, its stores (by weapon and round), its last heading (for its bank). */
  const make = () => {
    const root = source.clone(true);
    root.traverse(o => {
      o.layers.set(layer);
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; if ((m.material as THREE.Material).name === 'a10_muzzle_flash') m.visible = false; }
    });
    const levels = ['near', 'middle', 'far'].map(n => root.getObjectByName(n)!);
    const stores: { node: THREE.Object3D; weapon: string; round: number }[] = [];
    root.traverse(o => { const u = o.userData as { weapon?: string; round?: number }; if (u.weapon && u.weapon !== 'gau8') stores.push({ node: o, weapon: u.weapon, round: u.round ?? 1 }); });
    root.visible = false;
    scene.add(root);
    return { root, levels, stores, heading: NaN };
  };
  const pool = Array.from({ length: MAX }, make), e = new THREE.Euler(0, 0, 0, 'YXZ');
  const egress = egressTracker();
  const withEgress = egress.of;
  return {
    /** Draws the snapshot's aircraft; `perPx(p)` the metres a pixel covers there. */
    update(s: Snapshot, perPx: (x: number, y: number, z: number) => number) {
      const all = withEgress(s.aircraft, s.clock.time);
      pool.forEach((one, k) => {
        const a: AircraftPose | undefined = all[k];
        one.root.visible = !!a;
        if (!a) { one.heading = NaN; return; }
        const mpp = perPx(a.x, a.y, a.z);
        const size = THREE.MathUtils.clamp(real * SCALE, LEAST_PX * mpp, MOST_PX * mpp), shown = size / mpp;
        one.levels.forEach((l, j) => { l.visible = j === (shown >= LEVEL_PX.near ? 0 : shown < LEVEL_PX.far ? 2 : 1); });
        // Banking into its turn (from its heading's change), nose down falling.
        const turn = Number.isNaN(one.heading) ? 0 : Math.atan2(Math.sin(a.heading - one.heading), Math.cos(a.heading - one.heading));
        one.heading = a.heading;
        const bank = a.health <= 0 ? 0.9 : THREE.MathUtils.clamp(turn * 25, -1, 1), pitch = a.health <= 0 ? -0.7 : a.id.endsWith('~') ? Math.atan(EGRESS.climb) : 0;
        one.root.position.set(a.x, a.z, -a.y);
        one.root.quaternion.setFromEuler(e.set(pitch, -a.heading, -bank, 'YXZ'));
        one.root.scale.setScalar(size / real);
        // Its spent stores hidden: a store shows while its weapon has at least its round left.
        const view = s.hud?.assets.find(v => v.spec.id === a.asset);
        for (const st of one.stores) { const w = view?.weapons.find(q => q.spec.id === st.weapon); st.node.visible = !w || w.rounds >= st.round; }
      });
    },
    dispose() { for (const one of pool) scene.remove(one.root); },
  };
}

/** The aircraft flying on after their pass (the owner: it "dissappears instead of egressing"): each aircraft's last
 * pose and its velocity (from its motion between snapshots) kept by id; one that leaves the snapshot unhurt (its pass
 * over: the rules give its pose no longer) flies on along its velocity and climbs away for EGRESS.s, as a pose of its
 * own (its id with a `~`). A falling one that leaves has hit the ground and is not flown on. */
export function egressTracker() {
  const last = new Map<string, { pose: AircraftPose; t: number; vx: number; vy: number }>();
  const leaving: { pose: AircraftPose; t: number; vx: number; vy: number }[] = [];
  return {
    /** The snapshot's `aircraft` at `time`, and those flying on after their pass. */
    of(aircraft: readonly AircraftPose[], time: number): AircraftPose[] {
      for (const a of aircraft) {
        const was = last.get(a.id), dt = was ? time - was.t : 0;
        const vx = was && dt > 0.01 ? (a.x - was.pose.x) / dt : was?.vx ?? 0, vy = was && dt > 0.01 ? (a.y - was.pose.y) / dt : was?.vy ?? 0;
        last.set(a.id, { pose: a, t: time, vx, vy });
      }
      for (const [id, l] of last) {
        if (aircraft.some(a => a.id === id)) continue;
        last.delete(id);
        if (l.pose.health > 0 && Math.hypot(l.vx, l.vy) > 1) leaving.push(l);
      }
      for (let k = leaving.length - 1; k >= 0; k--) if (time - leaving[k]!.t > EGRESS.s || time < leaving[k]!.t) leaving.splice(k, 1);
      return [...aircraft, ...leaving.map(l => {
        const a = time - l.t;
        return { ...l.pose, id: `${l.pose.id}~`, x: l.pose.x + l.vx * a, y: l.pose.y + l.vy * a, z: l.pose.z + Math.hypot(l.vx, l.vy) * EGRESS.climb * a };
      })];
    },
  };
}
