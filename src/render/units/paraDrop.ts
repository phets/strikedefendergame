/**
 * The paratroopers drawn (a video game; the owner's feature of 2026-11-28, the rules' drop: src/rules/ground.ts; the
 * models by 3D Models, assets/props/parachute and assets/props/occupied): no human figure anywhere.
 *
 * - **A team's canopy** opens where the C-130 lets it go and glides to its house's roof: a curve to one side, its brakes
 *   pulled on the side it turns to, both pulled for the flare at the end, landing when the rules land the team. Then it
 *   is gone: the team is in the house.
 * - **A lost team** leaves its collapsed white chute where it came down (one of three crumpled shapes).
 * - **A house we hold** wears the occupied kit: a fluorescent flag on its roof, its cloth waving, sandbags in its front
 *   window, a shutter swung open beside them, and a recognition panel on the ground before it.
 * - **A house the enemy holds** (a nest: a BMP-2's squad in it, src/rules/dismount.ts) wears the same kit in his
 *   colour, a red flag, and no panel (the owner's choice of 2026-11-30: the kit, no figures); the moment it is taken, a
 *   short trail of dust runs from the BMP-2 to its door (puffs handed to the smoke, `dust`).
 *
 * The models stand at 1.5 × life, as the vehicles do (lookUnits.ts). Rendering decides nothing: the rules give where and
 * when; this only draws.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, positionLocal, sin, time, vec3 } from 'three/tsl';
import { gltfLoader } from '../look/ktx2';
import type { LoosePuff } from './smoke';

/** A point of the area, m (x east, y north, z up: above sea level). */
export interface Xyz { x: number; y: number; z: number }
/** A team under its canopy: where it was let go and the roof it lands on (its middle, the roof's height), when it was
 * let go and when it lands (game time, s), and the side it turns to (1 right, −1 left). */
export interface DropPose { id: string; from: Xyz; to: Xyz; t0: number; t1: number; side: number }
/** A lost team's chute on the ground: where (z the ground's height), its heading (rad, clockwise from north), which of
 * the three shapes. */
export interface ClothPose { id: string; x: number; y: number; z: number; heading: number; kind: number }
/** A house we hold: its outline's box (middle, half sizes, the cos and sin of its turn: markLayer's boxOf), its ground
 * and its roof's height (m above sea level). */
export interface HeldPose { id: string; box: readonly number[]; ground: number; roof: number }
/** A house the enemy holds: as a held one, and where its carrier is now (the rules' frame), or null when gone. */
export interface NestPose extends HeldPose { from: { x: number; y: number } | null }
/** The enemy's kit: its flag's colour (linear, a faded red cloth); the run to the door: how long it takes, s, how long
 * its dust hangs after, s, its puffs, their size (m, birth and end), density and colour (DUST's, smoke.ts). */
// (The dust larger and darker than a hit's: at 2.5 to 6 m and a hit's pale colour it did not read on the pale fields.)
const NEST = { flag: [0.85, 0.07, 0.04], runS: 2.2, hangS: 3, puffs: 10, from: 5, to: 12, density: 0.7, dust: [0.3, 0.26, 0.2] } as const;

/** How far over the drawn ground a chute lies, m: the ground is drawn up to about a metre over its sampled height. The
 * billowed cloth (3D Models' chute_ground, about 0.6 m tall on average, 1.4 m at most, at 1.5 x) clears it at 0.6, and
 * its ground-level edges stay tucked in (1.5 for the old near-flat strip). */
const CHUTE_LIFT = 0.6;
/** The models' scale (the vehicles' 1.5 × life); the canopy's opening, s; the flare's share of the glide; how far the
 * glide's curve bows out of the straight line, of its length; the brakes' most, rad; how far a team falls out of the
 * ramp while its canopy opens, m. */
const LOOK = { scale: 1.5, openS: 1.2, flare: 0.9, bow: 0.28, brake: 1.0, fall: 12 } as const;
/** The least sizes on the screen, px: a canopy's span (8.1 m), a chute's length (8 m), a held house's flag (2.3 m);
 * how far past its own size the flag may grow (it must not tower over its house). */
const LEAST = { canopy: 34, canopySpan: 8.1, chute: 24, chuteLength: 8, flag: 16, flagHeight: 2.3, flagMost: 4 } as const;
/** A nest's least sizes on the screen, px: its flag (larger than ours: the enemy's ring tints the ground round it) and
 * its SAM set (3D Models' nest.glb, about 1.8 m long); how far past their own size each may grow. */
const NEST_LEAST = { flag: 48, flagMost: 14, sam: 30, samLength: 1.8, samMost: 12 } as const;
/** The cloth's wave: how far it swings, m, its speed, rad/s, and its waves along it. */
const WAVE = { reach: 0.12, speed: 5, along: 7 } as const;

const files = { canopy: new URL('../../../packed/props/canopy.glb', import.meta.url).href, cloth: new URL('../../../packed/props/chute_ground.glb', import.meta.url).href, kit: new URL('../../../packed/props/occupied.glb', import.meta.url).href, nest: new URL('../../../packed/props/nest.glb', import.meta.url).href };

/** The paratroopers' models loaded into `scene`, on the drawn ground `groundAt` and the drawn roofs `roofAt` (a house's
 * highest roof point at a place, src/render/houses/roofTops.ts; none: the rules' roof, the map's top); `update` puts
 * them where the frame's drops, chutes and held houses are. */
export async function paraDrop(scene: THREE.Scene, groundAt: (x: number, y: number) => number, roofAt: (x: number, y: number) => number | null = () => null) {
  const [canopyFile, clothFile, kitFile, nestFile] = await Promise.all([gltfLoader().loadAsync(files.canopy), gltfLoader().loadAsync(files.cloth), gltfLoader().loadAsync(files.kit), gltfLoader().loadAsync(files.nest)]);
  const group = new THREE.Group();
  group.name = 'paraDrop';
  scene.add(group);
  waveCloth(kitFile.scene);
  const canopies = pool(() => { const o = canopyFile.scene.clone(true); o.userData.kind = 'canopy'; return o; }, group), cloths = pool(() => { const g = new THREE.Group(); g.userData.kind = 'cloth'; return g; }, group), kits = pool(() => kitOf(kitFile.scene), group);
  const shapes = [1, 2, 3].map(k => clothFile.scene.getObjectByName(`chute_${k}`)!);
  // The enemy's kit: the same, its flag's cloth his red, no recognition panel.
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
    /** The frame's drops, chutes and held houses at game time `t`, `perPx` the metres a px covers at a point (each kept
     * to its least size on the screen). */
    update(drops: readonly DropPose[], lost: readonly ClothPose[], held: readonly HeldPose[], t: number, perPx: (x: number, y: number, z: number) => number, nests: readonly NestPose[] = []): void {
      canopies.begin();
      for (const d of drops) if (t >= d.t0 && t < d.t1) { const o = canopies.take(d.id); glide(o, d, t); o.scale.multiplyScalar(Math.max(1, (LEAST.canopy * perPx(o.position.x, -o.position.z, o.position.y)) / (LEAST.canopySpan * LOOK.scale))); }
      canopies.end();
      // (What is drawn, for the checks: window.__look.para.)
      const first = group.children.find(o => o.visible && o.userData.kind === 'canopy');
      group.userData.report = { canopies: group.children.filter(o => o.visible && o.userData.kind === 'canopy').length, first: first ? [Math.round(first.position.x), Math.round(first.position.y), Math.round(first.position.z), +first.scale.x.toFixed(2)] : null };
      cloths.begin();
      for (const c of lost) {
        const g = cloths.take(c.id);
        if (!g.children.length) { const s = shapes[c.kind % shapes.length]!.clone(true); s.position.set(0, 0, 0); g.add(s); }
        // (On the drawn ground, not the rules' heights, and CHUTE_LIFT over it.)
        g.position.set(c.x, groundAt(c.x, c.y) + CHUTE_LIFT, -c.y);
        g.rotation.set(0, -c.heading, 0);
        g.scale.setScalar(Math.max(LOOK.scale, (LEAST.chute * perPx(c.x, c.y, 0)) / LEAST.chuteLength));
      }
      cloths.end();
      const cloth = group.children.find(o => o.visible && o.userData.kind === 'cloth');
      group.userData.report = { ...group.userData.report, cloths: group.children.filter(o => o.visible && o.userData.kind === 'cloth').length, cloth: cloth ? [Math.round(cloth.position.x), +cloth.position.y.toFixed(1), Math.round(cloth.position.z), +cloth.scale.x.toFixed(2), cloth.children.length] : null, clothBox: cloth ? (() => { cloth.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(cloth), z = bx.getSize(new THREE.Vector3()); let meshes = 0; cloth.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes++; }); return [+z.x.toFixed(1), +z.y.toFixed(1), +z.z.toFixed(1), meshes]; })() : null };
      kits.begin();
      for (const h of held) {
        const g = kits.take(h.id);
        const roof = roofAt(h.box[0] ?? 0, h.box[1] ?? 0) ?? h.roof;
        placeKit(g, { ...h, roof, ground: groundAt(h.box[0] ?? 0, h.box[1] ?? 0) });
        const flag = g.getObjectByName('flag')!, grow = Math.min(LEAST.flagMost, Math.max(1, (LEAST.flag * perPx(h.box[0] ?? 0, h.box[1] ?? 0, roof)) / (LEAST.flagHeight * LOOK.scale)));
        flag.scale.multiplyScalar(grow);
      }
      kits.end();
      // The enemy's: his kit on each nest; the first frame a nest is seen, its run from its carrier to its door begins.
      enemyKits.begin();
      for (const h of nests) {
        const g = enemyKits.take(h.id);
        // (On the drawn roof, as ours: the rules' roof is the map's top, inside the drawn one.)
        const roof = roofAt(h.box[0] ?? 0, h.box[1] ?? 0) ?? h.roof;
        placeKit(g, { ...h, roof, ground: groundAt(h.box[0] ?? 0, h.box[1] ?? 0) });
        // The set on the roof's middle, aimed out with the front wall; the flag a third of the way along the ridge
        // (beside the set, not hidden by it); each kept to its least size on the screen.
        const [cx = 0, cy = 0, hx = 1, hy = 1, c = 1, sn = 0] = h.box, long = hx >= hy, along = long ? { x: c, y: sn } : { x: -sn, y: c }, mpp = perPx(cx, cy, roof);
        const flag = g.getObjectByName('flag')!, sam = g.getObjectByName('sam')!, half = (long ? hx : hy) * 0.35;
        flag.position.set(cx + along.x * half, roof, -(cy + along.y * half));
        flag.scale.multiplyScalar(Math.min(NEST_LEAST.flagMost, Math.max(1, (NEST_LEAST.flag * mpp) / (LEAST.flagHeight * LOOK.scale))));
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
      group.userData.report = { ...group.userData.report, nests: nests.length, nest: n0 ? [Math.round(n0.box[0] ?? 0), Math.round(n0.box[1] ?? 0), +n0.roof.toFixed(1), +(roofAt(n0.box[0] ?? 0, n0.box[1] ?? 0) ?? NaN).toFixed(1)] : null, door: firstNest ? [Math.round(firstNest.door.x), Math.round(firstNest.door.y)] : null, taken: firstNest ? +firstNest.t0.toFixed(1) : null, dust: self.dust.length };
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

/** A canopy at game time `t` of drop `d`: opening, then on its curve (a quadratic bowed to its side), heading along it,
 * banked and its brake pulled into its turn, both brakes pulled for the flare. */
function glide(o: THREE.Object3D, d: DropPose, t: number): void {
  const u = Math.min(1, Math.max(0, (t - d.t0) / Math.max(0.1, d.t1 - d.t0)));
  const dx = d.to.x - d.from.x, dy = d.to.y - d.from.y, len = Math.hypot(dx, dy) || 1, bow = LOOK.bow * len * d.side;
  const cx = (d.from.x + d.to.x) / 2 + (dy / len) * bow, cy = (d.from.y + d.to.y) / 2 - (dx / len) * bow;
  const at = (s: number) => ({ x: (1 - s) ** 2 * d.from.x + 2 * s * (1 - s) * cx + s * s * d.to.x, y: (1 - s) ** 2 * d.from.y + 2 * s * (1 - s) * cy + s * s * d.to.y });
  const p = at(u), q = at(Math.min(1, u + 0.01)), r = at(Math.max(0, u - 0.01)), fx = q.x - r.x || dx, fy = q.y - r.y || dy;
  // (Its height eased down: steeper early, level at the flare; while it opens, a short fall out of the ramp first.)
  const opening = Math.min(1, (t - d.t0) / LOOK.openS), z = d.from.z + (d.to.z - d.from.z) * (1 - (1 - u) ** 1.6) - LOOK.fall * Math.sin((opening * Math.PI) / 2) * (1 - u);
  o.position.set(p.x, z, -p.y);
  const open = Math.min(1, (t - d.t0) / LOOK.openS), turn = u < LOOK.flare ? d.side * (1 - u) : 0;
  o.rotation.set(0, Math.atan2(-fx, fy), -turn * 0.35, 'YXZ');
  o.scale.setScalar(LOOK.scale * (0.2 + 0.8 * open * open));
  const flare = u >= LOOK.flare ? (u - LOOK.flare) / (1 - LOOK.flare) : 0;
  const left = o.getObjectByName('brake_L'), right = o.getObjectByName('brake_R');
  if (left) left.rotation.x = LOOK.brake * Math.max(flare, turn < 0 ? -turn : 0);
  if (right) right.rotation.x = LOOK.brake * Math.max(flare, turn > 0 ? turn : 0);
}

/** The occupied kit: the flag (with its cloth), the sandbags, the shutter and the panel, each its own copy. */
function kitOf(file: THREE.Object3D): THREE.Object3D {
  const g = new THREE.Group();
  for (const name of ['flag', 'sandbags', 'shutter', 'panel']) { const o = file.getObjectByName(name)!.clone(true); o.name = name; o.position.set(0, 0, 0); g.add(o); }
  return g;
}

/** Where house `h`'s front door is: the middle of its front wall (the box's long side, facing out; placeKit's). */
function doorOf(h: HeldPose): { x: number; y: number } {
  const [cx = 0, cy = 0, hx = 1, hy = 1, c = 1, s = 0] = h.box, long = hx >= hy;
  const out = long ? { x: -s, y: c } : { x: c, y: s }, half = long ? hy : hx;
  return { x: cx + out.x * half, y: cy + out.y * half };
}

/** The kit placed on held house `h`: the flag on the roof's middle, the sandbags in the front wall's window (the box's
 * long side, facing out), the shutter open beside them, the panel on the ground before the house. */
function placeKit(g: THREE.Object3D, h: HeldPose): void {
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
