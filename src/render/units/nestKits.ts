/**
 * The enemy's nests drawn (a video game; the rules': a BMP-2's squad in a building, src/rules/dismount.ts; the models by
 * 3D Models, assets/props/occupied and assets/props/nest): no human figure anywhere. A house the enemy holds wears the
 * occupied kit in his colour: a red flag waving on its roof, sandbags in its front window, a shutter swung open beside
 * them, and the SAM team's set on the roof (the owner's choice of 2026-11-30: the kit, no figures); the moment it is
 * taken, a short trail of dust runs from the BMP-2 to its door (puffs handed to the smoke, `dust`).
 *
 * The models stand at 1.5 × life, as the vehicles do (lookUnits.ts). Rendering decides nothing: the rules give where and
 * when; this only draws.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, positionLocal, sin, time, vec3 } from 'three/tsl';
import { createGltfLoader } from '../core/ktx2';
import type { LoosePuff } from './smokeTypes';
import type { HeightFn, MetresPerPx } from '../types';
import type { NestPose } from '../../contract/snapshot';

/** The enemy's kit: its flag's colour (linear, a faded red cloth); the run to the door: how long it takes, s, how long
 * its dust hangs after, s, its puffs, their size (m, birth and end), density and colour (DUST's, smoke.ts). */
// (The dust larger and darker than a hit's: at 2.5 to 6 m and a hit's pale colour it did not read on the pale fields.)
const NEST = { flag: [0.85, 0.07, 0.04], runS: 2.2, hangS: 3, puffs: 10, from: 5, to: 12, density: 0.7, dust: [0.3, 0.26, 0.2] } as const;

/** The models' scale (the vehicles' 1.5 × life). */
const LOOK = { scale: 1.5 } as const;
/** A nest's least sizes on the screen, px: its flag (the kit's, 2.3 m tall; the enemy's ring tints the ground round it)
 * and its SAM set (3D Models' nest.glb, about 1.8 m long); how far past their own size each may grow. */
const NEST_LEAST = { flag: 48, flagHeight: 2.3, flagMost: 14, sam: 30, samLength: 1.8, samMost: 12 } as const;
/** The cloth's wave: how far it swings, m, its speed, rad/s, and its waves along it. */
const WAVE = { reach: 0.12, speed: 5, along: 7 } as const;

const files = { kit: new URL('../../../packed/props/occupied.glb', import.meta.url).href, nest: new URL('../../../packed/props/nest.glb', import.meta.url).href };

/** The nests' models loaded into `scene`, on the drawn ground `groundAt` and the drawn roofs `roofAt` (a house's
 * highest roof point at a place, src/render/houses/roofTops.ts; none: the rules' roof, the map's top); `update` puts
 * them where the frame's nests are. */
export async function createNestKits(scene: THREE.Scene, groundAt: HeightFn, roofAt: (x: number, y: number) => number | null = () => null) {
  const [kitFile, nestFile] = await Promise.all([createGltfLoader().loadAsync(files.kit), createGltfLoader().loadAsync(files.nest)]);
  const group = new THREE.Group();
  group.name = 'nestKits';
  scene.add(group);
  waveCloth(kitFile.scene);
  // The enemy's kit: its flag's cloth his red, no recognition panel.
  const red = new Map<THREE.Material, THREE.Material>();
  const enemyKits = pool(() => {
    const g = kitOf(kitFile.scene);
    g.getObjectByName('panel')!.visible = false;
    g.getObjectByName('flag')!.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !/cloth/i.test(`${o.name} ${(m.material as THREE.Material).name}`)) return;
      const src = m.material as THREE.MeshStandardMaterial;
      if (!red.has(src)) { const c = src.clone(); c.color.setRGB(NEST.flag[0], NEST.flag[1], NEST.flag[2]); if (c.map) c.map = null; red.set(src, c); }
      m.material = red.get(src)!;
    });
    // The SAM team's set (3D Models', #333: the launcher on its stand, its crate and spare round, no one).
    const sam = nestFile.scene.clone(true);
    sam.name = 'sam';
    g.add(sam);
    g.userData.kind = 'nest';
    return g;
  }, group);
  /** Each nest's run to its door: when it was first seen, from where (its carrier, or none) and to where. */
  const runs = new Map<string, { t0: number; from: { x: number; y: number } | null; door: { x: number; y: number } }>();
  const dustNow = (t: number) => {
    const out = self.dust;
    out.length = 0;
    for (const [id, r] of runs) {
      const age = t - r.t0;
      if (age > NEST.runS + NEST.hangS || age < 0) { if (age > 60) runs.delete(id); continue; }
      if (!r.from) continue;
      for (let k = 0; k < NEST.puffs; k++) {
        // (Each puff raised where the squad was when it passed, then hanging and thinning.)
        const u = (k + 0.5) / NEST.puffs, born = u * NEST.runS, a = age - born;
        if (a < 0) continue;
        const f = Math.min(1, a / NEST.hangS), x = r.from.x + (r.door.x - r.from.x) * u, y = r.from.y + (r.door.y - r.from.y) * u;
        out.push({ x, y, z: groundAt(x, y) + 1 + 1.5 * f, size: NEST.from + (NEST.to - NEST.from) * Math.sqrt(f), f, colour: NEST.dust, density: NEST.density, seed: (k * 0.137 + id.length * 0.31) % 1 });
      }
    }
  };
  const self = {
    group,
    /** The frame's nests at game time `t`, `metresPerPx` the metres a px covers at a point (each kept to its least size
     * on the screen). */
    update(nests: readonly NestPose[], t: number, metresPerPx: MetresPerPx): void {
      // The enemy's: his kit on each nest; the first frame a nest is seen, its run from its carrier to its door begins.
      enemyKits.begin();
      for (const h of nests) {
        const g = enemyKits.take(h.id);
        // (On the drawn roof: the rules' roof is the map's top, inside the drawn one.)
        const roof = roofAt(h.box[0] ?? 0, h.box[1] ?? 0) ?? h.roof;
        placeKit(g, { ...h, roof, ground: groundAt(h.box[0] ?? 0, h.box[1] ?? 0) });
        // The set on the roof's middle, aimed out with the front wall; the flag a third of the way along the ridge
        // (beside the set, not hidden by it); each kept to its least size on the screen.
        const [cx = 0, cy = 0, hx = 1, hy = 1, c = 1, sn = 0] = h.box, long = hx >= hy, along = long ? { x: c, y: sn } : { x: -sn, y: c }, mpp = metresPerPx(cx, cy, roof);
        const flag = g.getObjectByName('flag')!, sam = g.getObjectByName('sam')!, half = (long ? hx : hy) * 0.35;
        flag.position.set(cx + along.x * half, roof, -(cy + along.y * half));
        flag.scale.multiplyScalar(Math.min(NEST_LEAST.flagMost, Math.max(1, (NEST_LEAST.flag * mpp) / (NEST_LEAST.flagHeight * LOOK.scale))));
        sam.position.set(cx, roof, -cy);
        sam.rotation.set(0, flag.rotation.y, 0);
        sam.scale.setScalar(LOOK.scale * Math.min(NEST_LEAST.samMost, Math.max(1, (NEST_LEAST.sam * mpp) / (NEST_LEAST.samLength * LOOK.scale))));
        const seen = runs.get(h.id);
        // (Seen again from the start: a restart's clock went back.)
        if (!seen || t < seen.t0) runs.set(h.id, { t0: t, from: h.from, door: doorOf(h) });
      }
      enemyKits.end();
      dustNow(t);
      // (For the checks: the nests drawn, the first one's middle with its rules' and drawn roof, its door and when it was
      // taken, and the dust's puffs now.)
      const firstNest = nests[0] ? runs.get(nests[0].id) : undefined, n0 = nests[0];
      group.userData.report = { nests: nests.length, nest: n0 ? [Math.round(n0.box[0] ?? 0), Math.round(n0.box[1] ?? 0), +n0.roof.toFixed(1), +(roofAt(n0.box[0] ?? 0, n0.box[1] ?? 0) ?? NaN).toFixed(1)] : null, door: firstNest ? [Math.round(firstNest.door.x), Math.round(firstNest.door.y)] : null, taken: firstNest ? +firstNest.t0.toFixed(1) : null, dust: self.dust.length };
    },
    /** The dust of the nests' runs this frame, as loose puffs for the smoke (smoke.ts LoosePuff). */
    dust: [] as LoosePuff[],
    dispose() { group.removeFromParent(); },
  };
  return self;
}

/** A pool of objects in `group`, taken by id frame by frame; those not taken this frame hidden. */
function pool(make: () => THREE.Object3D, group: THREE.Group) {
  const byId = new Map<string, THREE.Object3D>(), used = new Set<string>();
  return {
    begin() { used.clear(); },
    take(id: string): THREE.Object3D { let o = byId.get(id); if (!o) { o = make(); byId.set(id, o); group.add(o); } o.visible = true; used.add(id); return o; },
    end() { for (const [id, o] of byId) if (!used.has(id)) o.visible = false; },
  };
}

/** The occupied kit: the flag (with its cloth), the sandbags, the shutter and the panel, each its own copy. */
function kitOf(file: THREE.Object3D): THREE.Object3D {
  const g = new THREE.Group();
  for (const name of ['flag', 'sandbags', 'shutter', 'panel']) { const o = file.getObjectByName(name)!.clone(true); o.name = name; o.position.set(0, 0, 0); g.add(o); }
  return g;
}

/** Where house `h`'s front door is: the middle of its front wall (the box's long side, facing out; placeKit's). */
function doorOf(h: NestPose): { x: number; y: number } {
  const [cx = 0, cy = 0, hx = 1, hy = 1, c = 1, s = 0] = h.box, long = hx >= hy;
  const out = long ? { x: -s, y: c } : { x: c, y: s }, half = long ? hy : hx;
  return { x: cx + out.x * half, y: cy + out.y * half };
}

/** The kit placed on house `h`: the flag on the roof's middle, the sandbags in the front wall's window (the box's
 * long side, facing out), the shutter open beside them, the panel (hidden on the enemy's) on the ground before it. */
function placeKit(g: THREE.Object3D, h: NestPose): void {
  const [cx = 0, cy = 0, hx = 1, hy = 1, c = 1, s = 0] = h.box, long = hx >= hy;
  // (Out of the front wall: across the box's long side.)
  const out = long ? { x: -s, y: c } : { x: c, y: s }, half = long ? hy : hx, along = long ? { x: c, y: s } : { x: -s, y: c };
  const face = Math.atan2(out.x, -out.y), wall = { x: cx + out.x * half, y: cy + out.y * half };
  const place = (name: string, x: number, y: number, z: number, scale = LOOK.scale) => { const o = g.getObjectByName(name)!; o.position.set(x, z, -y); o.rotation.set(0, face, 0); o.scale.setScalar(scale); };
  place('flag', cx, cy, h.roof);
  place('sandbags', wall.x, wall.y, h.ground + 1.1);
  place('shutter', wall.x + along.x * 1.0, wall.y + along.y * 1.0, h.ground + 0.9);
  place('panel', cx + out.x * (half + 4), cy + out.y * (half + 4), h.ground + 0.05);
}

/** The flag's cloth made to wave: its points swung out of its plane by a wave running from the pole (its second uv
 * set's u: 0 at the pole, 1 at the free edge). Its own material, so the other props stand still. */
function waveCloth(root: THREE.Object3D): void {
  const cloth = root.getObjectByName('cloth') as THREE.Mesh | undefined;
  if (!cloth?.isMesh) return;
  const m = (cloth.material as THREE.MeshStandardMaterial).clone(), node = new THREE.MeshStandardNodeMaterial();
  node.copy(m as unknown as THREE.MeshStandardNodeMaterial);
  const u = attribute('uv1', 'vec2').x;
  node.positionNode = positionLocal.add(vec3(0, 0, sin(time.mul(WAVE.speed).sub(u.mul(WAVE.along))).mul(u).mul(WAVE.reach)));
  cloth.material = node;
}
