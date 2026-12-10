/**
 * The game's vehicles on the look (lookView.ts): each UnitPose drawn with the model of its type (packed/vehicles:
 * the T-72, the ZSU-23-4, the SA-9, the PT-76 and the BTR-60PB; MODELS below, from modelIds.ts), at the rules' drawn size (the body's length, balance.json
 * column.body), draped on the patch's drawn ground and tilted to its slope; its turret turned and its gun, guns or
 * launcher raised as the pose says, the ZSU's radar dish turning on its own; a knocked-out vehicle dark and burnt. The
 * rules' x and y are kept (what is hit is what is drawn); only its height and tilt come from the drawn ground (a few
 * decimetres at most along the routes).
 *
 * Its level by its size on the screen: the near level (road wheels, finer tracks and
 * turret) once it is drawn LEVEL_PX.near px long or more, the far one under LEVEL_PX.far, the middle between; its
 * tracks' links running as it drives (trackScroll.ts).
 *
 * Each model's level is walked as a tree of nodes (the models share the tank's format: hull > turret > gun or launcher,
 * the tracks and wheels the hull's); one instanced mesh per mesh node and level, so a wave of any size is a few draw
 * calls per type (and as many again for the silhouettes through cover).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, cameraFar, cameraNear, float, normalMap, normalView, positionView, positionViewDirection, step, texture, uv, viewZToPerspectiveDepth } from 'three/tsl';
import { createGltfLoader } from '../core/ktx2';
import type { UnitPose } from '../view';
import { linkLength, scrolledUv, createTrackRuns } from './trackScroll';
import { uploadUsed } from '../uploadUsed';
import { sharedGeometry } from '../disposeScene';
import type { HeightFn, MetresPerPx } from '../types';
import { NOT_VEHICLES, VEHICLE_MODEL_OF } from './modelIds';

/** The most vehicles of one type drawn at once. */
const MAX_UNITS = 400;
/** A vehicle's drawn length per metre of body radius (the stand-in's box, src/render/standin/units.ts). */
const LENGTH_PER_BODY = 1.75;
/** A knocked-out vehicle's tone (burnt), and a hurt one's at no health left (it darkens as it is hurt). */
const BURNT = new THREE.Color(0.16, 0.14, 0.12), WORN = new THREE.Color(0.62, 0.6, 0.58), WHOLE = new THREE.Color(1, 1, 1);
/** A wreck's pose (a knocked-out vehicle, any side): its turret turned askew by up to `turn` rad (never under `least`),
 * one wreck in `blown` with its turret lifted off and set down beside the hull, `aside` m out (the model's frame), its
 * ring `rest` m over the ground, tipped `tip` rad and turned `landed` of its askew turn; its gun dropped `gun` rad. Each
 * from the unit's id, so a wreck keeps its pose from frame to frame and on every page. Its damage as its mask reads it,
 * `damage`: everything the mask holds shows, but not its untouched texels (1, never). */
export const WRECK = { turn: 1.3, least: 0.35, blown: 0.25, aside: 4.8, landed: 0.3, rest: 0.45, tip: 0.4, gun: -0.13, damage: 0.99 } as const;
/** How dark a damage mask's soot and scorch make the paint, and its holes (the shelf's, src/ui/shelf/scorch.ts). */
const DARK = { soot: 0.6, scorch: 0.35, hole: 0.92 } as const;
/** A vehicle under forest (src/rules/cover.ts): its tone and its highlight's share, dimmed into the trees' shade. */
const COVERED = { tone: 0.45, highlight: 0.3 } as const;
/** The Bradley's TOW launcher raised, rad (the model's: 0 stowed to 90°). */
const TOW_RAISED = Math.PI / 2;
/** The rules' vehicle types and their models' files (packed/vehicles/<file>.glb: modelIds.ts, the units' one table);
 * any other type drawn as the tank. Types drawn by another layer (NOT_VEHICLES: a nest, the enemy's squad in a
 * building, paraDrop.ts: his kit on its roof, the crewless SAM set) are skipped. */
const MODELS = VEHICLE_MODEL_OF;
/** How fast the ZSU's radar dish turns, rad/s. */
const RADAR_SPIN = 1.3;
/** The drawn length on the screen, px, from which a vehicle takes the near level, and under which the far one. */
export const LEVEL_PX = { near: 110, far: 22 } as const;
/** The highlight, so the units are easy to spot: the enemy's colour, the anti-aircraft vehicles' own (told apart at a
 * glance); none on ours (the owner, 2026-12-10: the front's zones tell the sides apart). A rim
 * of it on the vehicle where its sides turn from the eye; its silhouette, dimmed, through whatever stands in front of
 * it (a roof, a house, trees). Strongest where the vehicle is small on the screen (FULL_PX long or less), weakest where
 * it is large (FAINT_PX or more). */
// (Signal colours found nowhere else in the scene, the roofs owning orange-red; within white, so the day's tone
// mapping (AgX) leaves them saturated: brighter than white, it pales them to pink.)
export const HIGHLIGHT = { enemy: new THREE.Color(0.9, 0.0, 0.015), antiAir: new THREE.Color(0.95, 0.6, 0.0), ours: new THREE.Color(0.08, 0.42, 1.0), rim: 1.6, through: 0.42, clear: 14, FULL_PX: 14, FAINT_PX: 90, faint: 0.22 } as const;

/** How strongly a vehicle `px` long on the screen is highlighted: 1 small, HIGHLIGHT.faint at FAINT_PX, none from twice
 * that (close in, on the near level, the rim would paint the dark tank red all over). */
export const highlightAt = (px: number) => {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  if (px > HIGHLIGHT.FAINT_PX) return HIGHLIGHT.faint * (1 - clamp((px - HIGHLIGHT.FAINT_PX) / HIGHLIGHT.FAINT_PX));
  return HIGHLIGHT.faint + (1 - HIGHLIGHT.faint) * (1 - clamp((px - HIGHLIGHT.FULL_PX) / (HIGHLIGHT.FAINT_PX - HIGHLIGHT.FULL_PX)));
};

/** The level a vehicle drawn `px` long takes: 0 near, 1 middle, 2 far. */
export const levelAt = (px: number) => (px >= LEVEL_PX.near ? 0 : px < LEVEL_PX.far ? 2 : 1);

/** How a node moves with the pose: turned (the turret), raised (the gun, the guns, the launcher), spinning (the dish),
 * or not at all. */
export const motionOf = (name: string): 'turret' | 'raise' | 'spin' | 'tow' | null => {
  const base = name.replace(/_[0-9]+$/, '');
  return base === 'turret' ? 'turret' : base === 'gun' || base === 'guns' || base === 'launcher' ? 'raise' : base === 'radar' ? 'spin' : base === 'tow' ? 'tow' : null;
};

/** A share in [0, 1) from `id`, and a second from the same id: an FNV-1a hash, each share through MurmurHash3's
 * finaliser (so ids that differ in one letter still land far apart); the same id, the same shares. */
export function idShares(id: string): [number, number] {
  let h = 2166136261;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619);
  const mix = (x: number) => { x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  return [mix(h), mix(h ^ 0x9e3779b9)];
}

/** Whether wreck `id`'s turret is lifted off and set down beside its hull (WRECK.blown of them). */
export const isBlownOff = (id: string) => idShares(id)[1] < WRECK.blown;

/** A wreck's turret and gun, after its node's rest under its parent (`w` = parent x rest on entry): the turret askew and
 * now and then lifted off beside the hull (`restY` its ring's height in the model's frame), the gun dropped (WRECK). */
export function wreckMotion(w: THREE.Matrix4, motion: 'turret' | 'raise', id: string, restY: number, m: THREE.Matrix4): THREE.Matrix4 {
  const [a] = idShares(id);
  if (motion === 'raise') return w.multiply(m.makeRotationX(WRECK.gun));
  const turn = Math.sign(a - 0.5 || 1) * (WRECK.least + (WRECK.turn - WRECK.least) * Math.abs(a * 2 - 1));
  if (isBlownOff(id)) {
    // (Set down beside the hull, on the side it turned to: out along x, down to its ring's resting height, tipped, and
    // turned only `landed` of the way, so a long turret lies along the hull instead of across it.)
    const side = Math.sign(turn);
    w.multiply(m.makeTranslation(side * WRECK.aside, WRECK.rest - restY, 0)).multiply(m.makeRotationZ(-side * WRECK.tip));
    return w.multiply(m.makeRotationY(-turn * WRECK.landed));
  }
  return w.multiply(m.makeRotationY(-turn));
}

/** A node of a level's tree: its parent (an index into the list, −1 the level), its rest matrix, how it moves; and, a
 * mesh node, its meshes (the vehicle and its silhouette through cover). */
type TreeNode = { parent: number; rest: THREE.Matrix4; motion: ReturnType<typeof motionOf>; inst?: THREE.InstancedMesh; ghost?: THREE.InstancedMesh };
/** A level of a model: its nodes (parents first) and their matrices this vehicle, its vehicles' highlights and states
 * (aState: the left and right tracks' runs, in links, and the damage, 0 whole to 1 knocked out), the length of track one link covers, and how many vehicles it draws this frame. */
type Level = { nodes: TreeNode[]; world: THREE.Matrix4[]; hi: THREE.InstancedBufferAttribute; state: THREE.InstancedBufferAttribute; link: number; n: number };
/** A model: its levels, its real length (m), its tracks' distance from its middle (m, for a turn's runs). */
type Model = { levels: Level[]; real: number; gauge: number; panel?: THREE.Vector3 };

/** A level's tree of nodes, its mesh nodes added to `scene`; `shared` the materials made so far (one per source material
 * and track side, and one silhouette for all: each material is a pipeline to compile before the first frame). */
function levelOf(scene: THREE.Scene, level: THREE.Object3D, shared: Map<string, THREE.Material>, mask: THREE.Texture | null = null): Level {
  const dynamic = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * size), size).setUsage(THREE.DynamicDrawUsage);
  const hi = dynamic(4), state = dynamic(3), nodes: TreeNode[] = [], index = new Map<THREE.Object3D, number>();
  let link = 1;
  level.traverse(o => {
    if (o === level) return;
    const node: TreeNode = { parent: index.get(o.parent!) ?? -1, rest: o.matrix.clone(), motion: motionOf(o.name) };
    index.set(o, nodes.length);
    nodes.push(node);
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const base = o.name.replace(/_[0-9]+$/, ''), side = base === 'tracks_L' ? 'x' : base === 'tracks_R' ? 'y' : undefined;
    const geometry = m.geometry.clone();
    geometry.setAttribute('aHighlight', hi);
    geometry.setAttribute('aState', state);
    if (side) link = linkLength(geometry);
    const src = m.material as THREE.MeshStandardMaterial, key = `${src.uuid}:${side ?? ''}`;
    if (!shared.has(key)) shared.set(key, rimmed(src, side, mask));
    if (!shared.has('through')) shared.set('through', throughCover());
    // (Each on a geometry of its own: freed with it, its instances go too, ../disposeScene.ts sharedGeometry.)
    const inst = new THREE.InstancedMesh(sharedGeometry(geometry), shared.get(key)!, MAX_UNITS);
    inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3).fill(1), 3);
    inst.castShadow = inst.receiveShadow = true;
    // Its silhouette through what covers it: the same instances, drawn only where something nearer hides them.
    const ghost = new THREE.InstancedMesh(sharedGeometry(geometry), shared.get('through')!, MAX_UNITS);
    ghost.instanceMatrix = inst.instanceMatrix;
    ghost.renderOrder = 10;
    for (const x of [inst, ghost]) { x.frustumCulled = false; x.count = 0; }
    scene.add(inst, ghost);
    node.inst = inst;
    node.ghost = ghost;
  });
  return { nodes, world: nodes.map(() => new THREE.Matrix4()), hi, state, link, n: 0 };
}

/** A model loaded from `url`: its three levels, added to `scene`, its paint read through its damage mask `mask` (none: no
 * mask, its wrecks only darkened). */
async function modelOf(scene: THREE.Scene, url: string, shared: Map<string, THREE.Material>, mask: THREE.Texture | null = null): Promise<Model> {
  const gltf = await createGltfLoader().loadAsync(url), root = gltf.scene.children[0] ?? gltf.scene;
  gltf.scene.updateMatrixWorld(true);
  const real = (root.userData as { size?: { length: number } }).size?.length ?? 6.95;
  const levels = ['near', 'middle', 'far'].map(name => levelOf(scene, gltf.scene.getObjectByName(name)!, shared, mask));
  let gauge = 1.4;
  gltf.scene.getObjectByName('middle')!.traverse(o => { if (/^(tracks|wheels)_L(_[0-9]+)?$/.test(o.name)) gauge = Math.abs(o.position.x) || gauge; });
  // (Where its air-recognition panel lies, in its own frame: our vehicles' models carry it, extras.recognitionPanel.)
  const centre = (root.userData as { recognitionPanel?: { centre?: number[] } }).recognitionPanel?.centre;
  return { levels, real, gauge, panel: centre ? new THREE.Vector3(centre[0], centre[1], centre[2]) : undefined };
}

/** A model to draw a vehicle by when its file is missing or broken (a builder's packed/ older than the game's): a
 * plain box the size of a tank, its three levels the same, so the game
 * plays on with that type drawn plainly and a warning in the console, instead of not starting. */
export function boxModel(scene: THREE.Scene, shared: Map<string, THREE.Material>): Model {
  const level = new THREE.Group(), hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 6.95), new THREE.MeshStandardMaterial({ color: 0x4a4a3a, roughness: 0.9 }));
  hull.name = 'hull';
  hull.position.y = 1.1;
  level.add(hull);
  level.updateMatrixWorld(true);
  hull.updateMatrix();
  return { levels: [0, 1, 2].map(() => levelOf(scene, level, shared)), real: 6.95, gauge: 1.4 };
}

/** Model file `file` at `url`, or the box (boxModel) with a console warning when it does not load; `mask` its damage
 * mask, if it has one. */
async function modelOrBox(scene: THREE.Scene, file: string, url: string | undefined, shared: Map<string, THREE.Material>, mask: Promise<THREE.Texture | null>): Promise<Model> {
  try {
    if (!url) throw new Error('not in packed/ (npm run pack:assets, or npm run pack:copy -- <a checkout that has it>)');
    return await modelOf(scene, url, shared, await mask.catch(() => null));
  } catch (e) {
    console.warn(`the ${file} model did not load, drawn as a box: ${String(e)}`);
    return boxModel(scene, shared);
  }
}

/** The vehicles layer: added to `scene`, updated each frame with the snapshot's units. `urlOf` gives a model file's URL
 * (MODELS' names), `maskOf` its damage mask (3D Models' assets/vehicles/<file>/<file>_damage.png: soot, scorch and holes
 * showing as a vehicle is hurt, all of them on its wreck), null for a model without one. */
export async function createLookUnits(scene: THREE.Scene, urlOf: (file: string) => string | undefined, surfaceAt: HeightFn, isAntiAir: (type: string) => boolean = () => false, maskOf: (file: string) => Promise<THREE.Texture | null> = async () => null): Promise<{ update(units: readonly UnitPose[], metresPerPx: MetresPerPx, time?: number, raised?: (u: UnitPose) => boolean, recoil?: (u: UnitPose) => number): void; deckOf(u: UnitPose): { x: number; y: number; z: number } | null; setCastShadow(on: boolean): void; dispose(): void }> {
  const files = [...new Set(Object.values(MODELS))], shared = new Map<string, THREE.Material>(), loaded = await Promise.all(files.map(f => modelOrBox(scene, f, urlOf(f), shared, maskOf(f))));
  const models = new Map(files.map((f, k) => [f, loaded[k]!]));
  const modelFor = (type: string) => models.get(MODELS[type] ?? 't72') ?? models.get('t72')!;
  const runs = createTrackRuns(), base = new THREE.Matrix4(), turn = new THREE.Matrix4();
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ'), c = new THREE.Color();
  /** `u`'s base matrix, draped on the drawn ground: its height the drawn ground's under its middle; its pitch and roll
   * from the ground under its ends and sides (the drawn length and width). Forward is −Z (north at heading 0); the
   * heading turns it clockwise from north. */
  const drape = (u: UnitPose, len: number, scale: number) => {
    const fx = Math.sin(u.heading), fy = Math.cos(u.heading), half = len / 2, side = (len * 0.52) / 2;
    const zf = surfaceAt(u.x + fx * half, u.y + fy * half), zb = surfaceAt(u.x - fx * half, u.y - fy * half);
    const zr = surfaceAt(u.x + fy * side, u.y - fx * side), zl = surfaceAt(u.x - fy * side, u.y + fx * side);
    const pitch = Math.atan2(zf - zb, len), roll = Math.atan2(zl - zr, 2 * side);
    return base.compose(p.set(u.x, (zf + zb + zr + zl) / 4, -u.y), q.setFromEuler(e.set(pitch, -u.heading, roll)), s.setScalar(scale));
  };
  /** Lays `u` as vehicle `k` of `level` (of `model`) at `time`. */
  const lay = (model: Model, level: Level, k: number, u: UnitPose, len: number, scale: number, strength: number, time: number) => {
    drape(u, len, scale);
    c.copy(u.health <= 0 ? BURNT : WORN).lerp(WHOLE, u.health <= 0 ? 0 : Math.max(0, Math.min(1, u.health)));
    if (u.isCovered) c.multiplyScalar(COVERED.tone);
    // Each node after its parent: its rest under the parent, then its own motion (a wreck's turret and gun its own: WRECK).
    const isWreck = u.health <= 0;
    level.nodes.forEach((nd, j) => {
      const w = level.world[j]!.multiplyMatrices(nd.parent < 0 ? base : level.world[nd.parent]!, nd.rest);
      if (isWreck && (nd.motion === 'turret' || nd.motion === 'raise')) {
        wreckMotion(w, nd.motion, u.id, nd.rest.elements[13], turn);
        // (A turret set down beside the hull rests on the drawn ground where it lies, not the hull's: on a slope too.)
        if (nd.motion === 'turret' && isBlownOff(u.id)) w.elements[13] = surfaceAt(w.elements[12], -w.elements[14]) + WRECK.rest * scale;
      }
      else if (nd.motion === 'turret') w.multiply(turn.makeRotationY(-u.turret));
      // (The gun raised, and kicked back along its barrel (+Z, forward is -Z) the first moments after a shot: unitFire.ts.)
      else if (nd.motion === 'raise') { w.multiply(turn.makeRotationX(u.gun)); const kick = recoilOf(u); if (kick) w.multiply(turn.makeTranslation(0, 0, kick)); }
      else if (nd.motion === 'spin') w.multiply(turn.makeRotationY(u.health > 0 ? time * RADAR_SPIN + u.x * 0.01 : 0));
      // (The Bradley's TOW launcher: stowed, or raised about its own +X while it fires: unitFire.ts.)
      else if (nd.motion === 'tow') w.multiply(turn.makeRotationX(isRaised(u) ? TOW_RAISED : 0));
      if (nd.inst) { nd.inst.setMatrixAt(k, w); nd.inst.setColorAt(k, c); }
    });
    // (Ours with no highlight: the owner, 2026-12-10, "the blue tint is disgusting"; the front's zones tell the two sides
    // apart. Their recognition panel, recognitionPanels.ts, is for the aircraft.)
    const colour = u.side === 'ours' ? HIGHLIGHT.ours : isAntiAir(u.type) ? HIGHLIGHT.antiAir : HIGHLIGHT.enemy, run = runs.of(u, model.gauge * scale);
    level.hi.setXYZW(k, colour.r, colour.g, colour.b, u.side === 'ours' ? 0 : strength * (u.isCovered ? COVERED.highlight : 1));
    level.state.setXYZ(k, run.left / scale / level.link, run.right / scale / level.link, isWreck ? WRECK.damage : Math.min(WRECK.damage, 1 - Math.max(0, u.health)));
  };
  const deck = new THREE.Vector3();
  /** Whether a unit's launcher is raised this frame (`update`'s `raised`). */
  let isRaised: (u: UnitPose) => boolean = () => false;
  /** How far a unit's gun is kicked back this frame, m (`update`'s `recoil`). */
  let recoilOf: (u: UnitPose) => number = () => 0;
  return {
    /** Where `u`'s air-recognition panel lies (the rules' frame, z its height), on its model's deck as drawn, or null
     * for a model without one (recognitionPanels.ts then lays it at a deck's height). */
    deckOf(u) {
      const model = modelFor(u.type);
      if (!model.panel) return null;
      const len = LENGTH_PER_BODY * u.body, scale = len / model.real;
      deck.copy(model.panel).applyMatrix4(drape(u, len, scale));
      return { x: deck.x, y: -deck.z, z: deck.y };
    },
    update(units, metresPerPx, time = 0, raised = () => false, recoil = () => 0) {
      isRaised = raised;
      recoilOf = recoil;
      for (const m of models.values()) for (const level of m.levels) level.n = 0;
      for (let k = 0; k < units.length; k++) {
        const u = units[k]!;
        if (NOT_VEHICLES.has(u.type)) continue;
        const model = modelFor(u.type), len = LENGTH_PER_BODY * u.body, px = len / metresPerPx(u.x, u.y, u.z), level = model.levels[levelAt(px)]!;
        if (level.n >= MAX_UNITS) continue;
        // The highlight: none on a wreck; else its kind's colour, as strong as it is small on the screen.
        lay(model, level, level.n++, u, len, len / model.real, u.health <= 0 ? 0 : highlightAt(px), time);
      }
      for (const m of models.values()) for (const level of m.levels) {
        uploadUsed(level.hi, level.n);
        uploadUsed(level.state, level.n);
        for (const nd of level.nodes) {
          if (!nd.inst || !nd.ghost) continue;
          nd.inst.count = nd.ghost.count = level.n;
          uploadUsed(nd.inst.instanceMatrix, level.n);
          uploadUsed(nd.inst.instanceColor, level.n);
        }
      }
    },
    /** Casting into the sun's shadows or not (not while the shadows are drawn once: staticSun.ts). */
    setCastShadow(on: boolean) { for (const m of models.values()) for (const level of m.levels) for (const nd of level.nodes) if (nd.inst) nd.inst.castShadow = on; },
    dispose() { for (const m of models.values()) for (const level of m.levels) for (const nd of level.nodes) for (const o of [nd.inst, nd.ghost]) if (o) { scene.remove(o); o.dispose(); } for (const mt of shared.values()) mt.dispose(); },
  };
}

/** The model's material, with the highlight's rim: its colour where the vehicle's surface turns from the eye (a fresnel
 * edge), as strong as the vehicle's highlight; on a track (`side` its run's component of aState), its links running;
 * elsewhere, given its damage mask, its soot, scorch and holes showing where the mask's value is under the vehicle's
 * damage (aState.z), as the shelf's scorched aircraft (src/ui/shelf/scorch.ts). */
function rimmed(src: THREE.MeshStandardMaterial, side?: 'x' | 'y', mask: THREE.Texture | null = null): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: src.aoMap, roughness: src.roughness, metalness: src.metalness });
  const h = attribute<'vec4'>('aHighlight', 'vec4'), edge = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2.5);
  material.emissiveNode = h.xyz.mul(edge.mul(HIGHLIGHT.rim).mul(h.w));
  if (side && src.map && src.normalMap && src.roughnessMap) {
    // Every map read at the shifted coordinates (glTF's ORM: occlusion R, roughness G, metalness B).
    const st = scrolledUv(side === 'x' ? attribute<'vec3'>('aState', 'vec3').x : attribute<'vec3'>('aState', 'vec3').y), at = (t: THREE.Texture) => texture(t, st.uv).grad(st.dx, st.dy);
    const orm = at(src.roughnessMap);
    material.colorNode = at(src.map);
    material.normalNode = normalMap(at(src.normalMap));
    material.roughnessNode = orm.g.mul(src.roughness);
    material.metalnessNode = orm.b.mul(src.metalness);
    material.aoNode = orm.r;
  } else if (mask && src.map) {
    const m = texture(mask, uv()), damage = attribute<'vec3'>('aState', 'vec3').z;
    const soot = step(m.g, damage).mul(DARK.soot), scorch = step(m.b, damage).mul(DARK.scorch), hole = step(m.r, damage).mul(DARK.hole);
    material.colorNode = texture(src.map, uv()).mul(float(1).sub(soot).mul(float(1).sub(scorch)).mul(float(1).sub(hole)));
  }
  return material;
}

/** The silhouette through cover: the highlight's colour, dimmed, drawn only where something nearer (a roof, a wall, a
 * crown) hides the vehicle (the depth test reversed, taken HIGHLIGHT.clear m nearer), soft at its outline; never written
 * to the depth. */
function throughCover(): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth });
  const h = attribute<'vec4'>('aHighlight', 'vec4'), face = normalView.dot(positionViewDirection).abs();
  // Its depth taken HIGHLIGHT.clear m nearer the eye, so the vehicle's own parts (a turret over its hull) never count as
  // what covers it; a roof, a wall or a crown well in front of it does.
  material.depthNode = viewZToPerspectiveDepth(positionView.z.add(HIGHLIGHT.clear), cameraNear, cameraFar);
  material.colorNode = h.xyz;
  material.opacityNode = h.w.mul(HIGHLIGHT.through).mul(face.mul(0.5).add(0.5));
  return material;
}
