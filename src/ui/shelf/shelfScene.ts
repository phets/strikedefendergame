/**
 * The unit shelf's own scene (a video game; the owner's design of 2026-11-28, unit-shelf-brief.md, dressed for 1985 on
 * 2026-12-11, "olive rail, foam, DYMO"): 3D Models' shelf modules (their shelf file in props: six bays between the money
 * end at the left and the stars end at the right), the rail an olive case's ribbed rim, dark grey foam laid in it
 * (foamBed.ts), lit by the room's lamp from above and the left. Each bay: a cut-out in the foam its unit lies in, the
 * projector's timer thrown round its edge (the time a unit is away or reloading), its rounds as dots of light in front,
 * a gun's shells standing in the foam beside them, black cloth tape across it when its unit is lost; its callsign on a
 * DYMO label on the rail's front (dymo.ts). An empty bay: its cut-out, empty, room to buy; a bay not open: plugged.
 * (The store's rail, shelfStore.ts, is dressed the same way.) The stands file gives a gun's shells only.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loaded } from '../table/deskModel';
import type { AssetSpec } from '../../rules/spec';
import { PIECE_OF, STAND_MODEL_OF } from '../../render/units/modelIds';
import { mergeStill } from './stillMerge';
import { bayFloor, BEAM, BED, foamSlab, lightTimer, paintModules, sharedFoam, PIP_ROW, PIP_SHAPE, plugFor, tapeOf, timerOf, type Hole } from './foamBed';
import { CUT } from './cutOut';
import { dymoLabel } from './dymo';

/** 3D Models' files: the shelf's modules and the stands. */
const FILES = {
  shelf: new URL('../../../packed/props/shelf.glb', import.meta.url).href,
  stands: new URL('../../../packed/props/stands.glb', import.meta.url).href,
} as const;

/** A unit's model id from its asset's id (`hog-2` a second HOG): its own, else its type's (the units' one table,
 * modelIds.ts). */
export const modelOf = (a: AssetSpec): string | undefined => a.model ?? STAND_MODEL_OF[a.id.replace(/-\d+$/, '')];
/** Whether asset `a` is a battery's gun (on a gun's stand, not an aircraft's). */
export const isGunOf = (a: AssetSpec): boolean => !!PIECE_OF[a.id.replace(/-\d+$/, '')];

/** The shelf's measures, m (their files'): a bay's width and how many, the money end's width, the stars end's (its
 * module and three bays' rail before it: room for four pennants, each with its figure and target on a card read at
 * 9 px at 1366 x 768), a unit's desk length over a bay, the stand's base radius. */
export const SHELF = { pitch: 0.32, stands: 6, money: 0.27, starsBays: 3, stars: 0.26 + 3 * 0.32, unit: 1.14, base: 0.055 } as const;
/** The shelf's whole width, m. */
export const SHELF_W = SHELF.money + SHELF.stands * SHELF.pitch + SHELF.stars;
/** Stand `k`'s middle along the shelf, m. */
export const standX = (k: number): number => -SHELF_W / 2 + SHELF.money + SHELF.pitch / 2 + k * SHELF.pitch;

/** One kind of stand's parts: its group, its wood (darkened when its unit is lost), the ring's fill and colour (TSL
 * uniforms), its pips, its band, its rod (an aircraft's), its shells (a gun's), its ring's inlay (on RING_LAYER too). */
export interface StandParts {
  group: THREE.Object3D; wood: THREE.MeshStandardMaterial[]; fill: { value: number }; tint: { value: THREE.Color };
  pips: THREE.Mesh[]; band: THREE.Object3D; rod: THREE.Object3D | null; shells: THREE.Object3D[]; ring: THREE.Mesh;
  /** A cut-out's timer's light round its edge (foamBed.ts), written as its fill changes; none on the store's stands. */
  light?: THREE.DataTexture;
}
/** The layer the stands' rings and the room's lights are on as well as the default: the rings' own pass draws it alone. */
const RING_LAYER = 30;
/** One bay: its cut-out's dressing for an aircraft and for a gun (one shown, by its unit), its plug (a bay not open),
 * and its label on the rail's front (shown for a unit: its key number and callsign pressed in it, `label`; its letters dimmed while its unit is lost, `lost`). */
export interface Stand { air: StandParts; gun: StandParts; plug: THREE.Object3D; tag: THREE.Object3D; label(callsign: string, key: number): void; lost(isLost: boolean): void }

/** A canvas texture painted by `draw`, `w` × `h` px, repeated `rx` × `ry`. */
export function painted(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rx = 1, ry = 1): THREE.CanvasTexture {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The parts of a file's group named `name`, or `name_<n>` (three's loader makes repeated names unique). */
export const partsNamed = (g: THREE.Object3D, name: RegExp): THREE.Object3D[] => g.children.filter(o => name.test(o.name.replace(/_\d+$/, '')) || name.test(o.name));
/** `scene` drawn by `camera` into `picture` on `r` (the renderer's target, clear colour and shadows put back). */
export function drawPicture(r: THREE.WebGPURenderer, picture: THREE.RenderTarget, scene: THREE.Scene, camera: THREE.Camera): void {
  const was = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), shadows = r.shadowMap.enabled, tone = r.toneMapping;
  r.shadowMap.enabled = true;
  r.setRenderTarget(picture); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, camera);
  r.setRenderTarget(was); r.setClearColor(clear, alpha); r.shadowMap.enabled = shadows; r.toneMapping = tone;
}

/** The rings of `scene` (RING_LAYER) drawn by `camera` over `picture` as it was last drawn on `r`: not cleared, its
 * depth kept, so each ring is drawn again where it shows, behind the models as before. The lamp's shadow map is not
 * drawn (the caller holds it: a ring casts nothing new). */
export function drawRings(r: THREE.WebGPURenderer, picture: THREE.RenderTarget, scene: THREE.Scene, camera: THREE.Camera): void {
  const was = r.getRenderTarget(), shadows = r.shadowMap.enabled, autoClear = r.autoClear, mask = camera.layers.mask;
  r.shadowMap.enabled = true; r.autoClear = false; camera.layers.set(RING_LAYER);
  try { r.setRenderTarget(picture); r.render(scene, camera); } finally {
    camera.layers.mask = mask; r.setRenderTarget(was); r.autoClear = autoClear; r.shadowMap.enabled = shadows;
  }
}

/** Scene `scene` lit as the room is: environment `env`, a sky, and the room's lamp, warm, from above and the left,
 * soft shadows of the models on the felt. */
export function lightRoom(scene: THREE.Scene, env: THREE.Texture): void {
  scene.environment = env;
  scene.environmentIntensity = 0.45;
  const sky = new THREE.HemisphereLight(0xfff0dc, 0x2a2620, 0.6);
  scene.add(sky);
  const lamp = new THREE.SpotLight(0xffe6c0, 9, 0, 0.8, 0.6, 1.2);
  // (Seen by the rings' own pass too: the rings lit by the same lights as in the whole shelf's.)
  sky.layers.enable(RING_LAYER); lamp.layers.enable(RING_LAYER);
  lamp.position.set(-1.4, 2.2, 1.6); lamp.target.position.set(0.2, 0, -0.05);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 6; lamp.shadow.bias = -0.0003; lamp.shadow.camera.near = 0.5; lamp.shadow.camera.far = 6;
  scene.add(lamp, lamp.target);
}

/** The shelf's scene: its lights, 3D Models' shelf, the stands; returns them for the shelf to dress. */
export async function shelfScene(renderer: THREE.WebGPURenderer): Promise<{ scene: THREE.Scene; stands: Stand[]; money: THREE.Object3D; stars: THREE.Object3D; shelf: THREE.Group; standsFile: THREE.Group }> {
  const scene = new THREE.Scene(), [shelf, standsFile] = await Promise.all([loaded(FILES.shelf), loaded(FILES.stands)]);
  lightRoom(scene, new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture);
  const put = (name: string, x: number) => {
    const o = shelf.getObjectByName(name)!.clone(true);
    o.position.set(x, 0, 0); o.traverse(q => { q.castShadow = q.receiveShadow = (q as THREE.Mesh).isMesh === true; });
    scene.add(o); return o;
  };
  // The money end at the left, flush with the first bay (its rail runs −0.14 to 0.13 of its middle), the stars end
  // at the right (−0.13 to 0.13); their dressing (counters, pennants, pins, tags) is the money's and the stars' to show.
  const money = put('shelf_end_money', -SHELF_W / 2 + 0.14), stars = put('shelf_end_stars', SHELF_W / 2 - 0.13);
  // (The stars' room: bare rail before their module, no tags.)
  for (let k = 0; k < SHELF.starsBays; k++) for (const t of partsNamed(put('shelf_bay', standX(SHELF.stands + k)), /^tag$/)) t.visible = false;
  for (const o of [...partsNamed(money, /^money_tag$/), ...partsNamed(stars, /^(pin|star_tag)_\d$/)]) o.visible = false;
  const bays = Array.from({ length: SHELF.stands }, (_, k) => put('shelf_bay', standX(k)));
  // The rail olive, its bed the cut-outs' floor; the foam laid over the bed, cut through for each bay and the money.
  paintModules(scene, bayFloor(bays.map((_, k) => standX(k)), SHELF.pitch));
  scene.updateMatrixWorld(true);
  const bed = new THREE.Box3();
  scene.traverse(o => { if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).name === 'foam floor') bed.expandByObject(o); });
  const tray = partsNamed(money, /^tray$/)[0], holes: Hole[] = bays.map((_, k) => ({ x: standX(k), z: CUT.z, halfW: CUT.halfW, halfD: CUT.halfD, r: CUT.r }));
  if (tray) {
    const box = new THREE.Box3().setFromObject(tray), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    holes.push({ x: c.x, z: c.z, halfW: size.x / 2 + 0.008, halfD: size.z / 2 + 0.01, r: 0.012 });
  }
  const foam = sharedFoam();
  scene.add(foamSlab(bed, holes, foam));
  const shells = partsNamed(standsFile.getObjectByName('stand_gun')!, /^shell_\d$/);
  const stands = bays.map((bay, k) => {
    const tag = partsNamed(bay, /^tag$/)[0]!, air = cutOutOf(standX(k), []), gun = cutOutOf(standX(k), shells);
    scene.add(air.group, gun.group);
    const plug = plugFor(foam); plug.position.set(standX(k), 0, CUT.z); scene.add(plug);
    tag.visible = false; tag.scale.set(...TAG.scale);
    tag.position.set(...(TAG.middle.map((v, j) => v * (1 - TAG.scale[j]!)) as [number, number, number]));
    // (Stood a hair proud of the rail's front: enlarged, its face met the rail's and the two fought, a bay's label washed out.)
    tag.position.z += TAG.proud;
    const label = dymoLabel(tag, TAG.canvasH);
    let text = '', isDim = false;
    return { air, gun, plug, tag, label: (callsign: string, key: number) => { text = `${key} ${callsign}`; label.print(text, undefined, isDim); }, lost: (isLost: boolean) => { isDim = isLost; if (text) label.print(text, undefined, isDim); } };
  });
  // (The bays' rails, still, drawn as one mesh a material: stillMerge.ts.)
  const rails: THREE.Mesh[] = [];
  scene.traverse(o => { if ((o as THREE.Mesh).isMesh && /^rail$/.test(o.parent?.name.replace(/_\d+$/, '') ?? '')) rails.push(o as THREE.Mesh); });
  mergeStill(scene, rails);
  return { scene, stands, money, stars, shelf, standsFile };
}

/** The bay label drawn larger than the file's card about its middle, taller than wide for its letters to read at 1366 ×
 * 768 (the file's 23 mm card is 8 px high on the screen), that middle, m, its canvas's height for that shape, px, and
 * how far it stands proud of the rail's front, m. */
const TAG = { scale: [1.5, 1.9, 1.5], middle: [0, -0.003, 0.165], canvasH: 230, proud: 0.003 } as const;

/** A bay's cut-out dressed at `x` along the shelf (its middle at CUT.z): the projector's timer round its edge (on
 * RING_LAYER too: the rings' own pass draws it), its rounds' dots of light in a row in front of it, `shells` (the
 * file's gun's, cloned) standing in the foam beside them, the cloth tape for a lost unit (hidden). */
export function cutOutOf(x: number, shells: readonly THREE.Object3D[]): StandParts {
  const group = new THREE.Group(), { strip, light, tint } = timerOf();
  group.position.set(x, 0, CUT.z); group.visible = false;
  strip.layers.enable(RING_LAYER);
  const dot = new THREE.MeshStandardMaterial({ color: 0x1c1d1c, roughness: 0.95, name: 'pip' });
  const pips = Array.from({ length: 6 }, (_, j) => {
    const p = new THREE.Mesh(PIP_SHAPE, dot.clone());
    p.position.set(PIP_ROW.x + j * PIP_ROW.pitch, BED.top + 0.0003, PIP_ROW.z); p.name = `pip_${j + 1}`; p.receiveShadow = true;
    return p;
  });
  // (A gun's shells upright in the foam at the cut-out's front right, a little sunk in.)
  const rack = shells.map((s, j) => {
    const c = s.clone(true);
    c.position.set(CUT.halfW - 0.012 - (shells.length - 1 - j) * 0.013, BED.top - 0.008, PIP_ROW.z);
    c.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
    return c;
  });
  const band = tapeOf();
  group.add(strip, ...pips, ...rack, band);
  return { group, wood: [], fill: { value: 0 }, tint, pips, band, rod: null, shells: rack, ring: strip, light };
}

/** The parts of stand `s` shown for its unit: the gun's stand for a gun, the aircraft's otherwise. */
export const shownPartsOf = (s: Stand, isGun: boolean): StandParts => (isGun ? s.gun : s.air);

/** Sets stand parts `p`'s timer to `share` of the cut-out's edge (0: none), in our colour while away, amber while
 * reloading. */
export function setRing(p: StandParts, share: number, kind: 'away' | 'reload'): void {
  p.fill.value = share;
  p.tint.value.copy(kind === 'away' ? BEAM.away : BEAM.reload);
  if (p.light) lightTimer(p.light, share);
}

