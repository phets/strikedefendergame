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
 *
 * The models stand at 1.5 × life, as the vehicles do (lookUnits.ts). Rendering decides nothing: the rules give where and
 * when; this only draws.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { attribute, positionLocal, sin, time, vec3 } from 'three/tsl';
import { gltfLoader } from '../look/ktx2';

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

/** The models' scale (the vehicles' 1.5 × life); the canopy's opening, s; the flare's share of the glide; how far the
 * glide's curve bows out of the straight line, of its length; the brakes' most, rad. */
/** How far over the drawn ground a chute lies, m: the ground drawn over its sampled height hid a cloth half a metre
 * thick (seen from above, the lift does not show). */
const CHUTE_LIFT = 1.5;
const LOOK = { scale: 1.5, openS: 1.2, flare: 0.9, bow: 0.28, brake: 1.0, fall: 12 } as const;
/** The least sizes on the screen, px: a canopy's span (8.1 m), a chute's length (8 m), a held house's flag (2.3 m);
 * how far past its own size the flag may grow (it must not tower over its house). */
const LEAST = { canopy: 34, canopySpan: 8.1, chute: 24, chuteLength: 8, flag: 16, flagHeight: 2.3, flagMost: 4 } as const;
/** The cloth's wave: how far it swings, m, its speed, rad/s, and its waves along it. */
const WAVE = { reach: 0.12, speed: 5, along: 7 } as const;

const files = { canopy: new URL('../../../packed/props/canopy.glb', import.meta.url).href, cloth: new URL('../../../packed/props/chute_ground.glb', import.meta.url).href, kit: new URL('../../../packed/props/occupied.glb', import.meta.url).href };

/** The paratroopers' models loaded into `scene`, on the drawn ground `groundAt`; `update` puts them where the frame's
 * drops, chutes and held houses are. */
export async function paraDrop(scene: THREE.Scene, groundAt: (x: number, y: number) => number) {
  const [canopyFile, clothFile, kitFile] = await Promise.all([gltfLoader().loadAsync(files.canopy), gltfLoader().loadAsync(files.cloth), gltfLoader().loadAsync(files.kit)]);
  const group = new THREE.Group();
  group.name = 'paraDrop';
  scene.add(group);
  waveCloth(kitFile.scene);
  readable(canopyFile.scene);
  const canopies = pool(() => { const o = canopyFile.scene.clone(true); o.userData.kind = 'canopy'; return o; }, group), cloths = pool(() => { const g = new THREE.Group(); g.userData.kind = 'cloth'; return g; }, group), kits = pool(() => kitOf(kitFile.scene), group);
  const shapes = [1, 2, 3].map(k => clothFile.scene.getObjectByName(`chute_${k}`)!);
  return {
    group,
    /** The frame's drops, chutes and held houses at game time `t`, `perPx` the metres a px covers at a point (each kept
     * to its least size on the screen). */
    update(drops: readonly DropPose[], lost: readonly ClothPose[], held: readonly HeldPose[], t: number, perPx: (x: number, y: number, z: number) => number): void {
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
        placeKit(g, { ...h, ground: groundAt(h.box[0] ?? 0, h.box[1] ?? 0) });
        const flag = g.getObjectByName('flag')!, grow = Math.min(LEAST.flagMost, Math.max(1, (LEAST.flag * perPx(h.box[0] ?? 0, h.box[1] ?? 0, h.roof)) / (LEAST.flagHeight * LOOK.scale)));
        flag.scale.multiplyScalar(grow);
      }
      kits.end();
    },
    dispose() { group.removeFromParent(); },
  };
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

/** The canopy's cloth (its `canopy` material: the file's olive drab) lightened to a pale khaki with a little light of
 * its own, so a canopy reads over woods and roofs from the game's camera (olive drab vanished in them); the file is
 * untouched. */
const CANOPY = { rgb: [0.62, 0.56, 0.4] as const, glow: 0.18 } as const;
function readable(root: THREE.Object3D): void {
  root.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.isMeshStandardMaterial || m.name !== 'canopy') return;
    m.color.setRGB(...CANOPY.rgb);
    m.emissive.setRGB(...CANOPY.rgb);
    m.emissiveIntensity = CANOPY.glow;
  });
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
