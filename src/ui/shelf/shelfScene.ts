/**
 * The unit shelf's own scene (a video game; the owner's design of 2026-11-28, docs in the lead's notes,
 * unit-shelf-brief.md): 3D Models' walnut shelf (their shelf file in props: six bays between the money end at the left
 * and the stars end at the right) with their turned stands on it (their stands file), lit by the room's lamp from
 * above and the left. Each stand: a walnut base with a ring inlay (the time a unit is away or reloading, filled along
 * its own turn), a row of pips (its rounds), a brass rod for an aircraft, a rack of shells for a gun, a mourning band
 * when its unit is lost. An empty bay: a shallow felt-lined recess in a thin walnut collar, room to buy.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { color, float, mix, step, uniform, uv } from 'three/tsl';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loaded } from '../table/deskModel';
import type { AssetSpec } from '../../rules/spec';
import { PIECE_OF, STAND_MODEL_OF } from '../../render/units/modelIds';
import { mergeStill } from './stillMerge';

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
/** A stand's height to its seat (the rod's top for an aircraft, the base's top for a gun), m: read from their file's
 * `seat` nodes as the shelf loads (these until then). */
export const SEAT = { air: 0.057, gun: 0.016 };
/** The pips' least width on the shelf, m: a file's smaller beads drawn up to it (a pixel at the shelf's size otherwise). */
const PIP_W = 0.009;

/** One kind of stand's parts: its group, its wood (darkened when its unit is lost), the ring's fill and colour (TSL
 * uniforms), its pips, its band, its rod (an aircraft's), its shells (a gun's), its ring's inlay (on RING_LAYER too). */
export interface StandParts {
  group: THREE.Object3D; wood: THREE.MeshStandardMaterial[]; fill: { value: number }; tint: { value: THREE.Color };
  pips: THREE.Mesh[]; band: THREE.Object3D; rod: THREE.Object3D | null; shells: THREE.Object3D[]; ring: THREE.Mesh;
}
/** The layer the stands' rings and the room's lights are on as well as the default: the rings' own pass draws it alone. */
const RING_LAYER = 30;
/** One bay: its aircraft stand and its gun stand (one shown, by its unit), its empty recess, and its tag on the rail's
 * front (shown for a unit: its callsign printed on it, `label`). */
export interface Stand { air: StandParts; gun: StandParts; socket: THREE.Group; tag: THREE.Object3D; label(callsign: string, key: number): Promise<void> }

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
/** Every mesh's materials under `o` named `name`, each cloned (its own for this stand, its colour kept as
 * `userData.base`) and put back. */
function ownMaterials(o: THREE.Object3D, name: RegExp): THREE.MeshStandardMaterial[] {
  const own: THREE.MeshStandardMaterial[] = [];
  o.traverse(q => {
    const mesh = q as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(m => { if (!name.test(m.name)) return m; const c = m.clone() as THREE.MeshStandardMaterial; c.userData.base = c.color.clone(); own.push(c); return c; });
    mesh.material = Array.isArray(mesh.material) ? list : list[0]!;
  });
  return own;
}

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
  const felt = findMaterial(shelf, 'felt'), walnut = findMaterial(shelf, 'wood');
  for (const kind of ['air', 'gun'] as const) { const seat = partsNamed(standsFile.getObjectByName(`stand_${kind}`)!, /^seat$/)[0]; if (seat) SEAT[kind] = seat.position.y; }
  const stands = Array.from({ length: SHELF.stands }, (_, k) => {
    const bay = put('shelf_bay', standX(k)), tag = partsNamed(bay, /^tag$/)[0]!;
    const air = standOf(standsFile, 'stand_air', standX(k)), gun = standOf(standsFile, 'stand_gun', standX(k));
    scene.add(air.group, gun.group);
    const socket = recess(felt, walnut); socket.position.set(standX(k), 0, -0.02); scene.add(socket);
    tag.visible = false; tag.scale.setScalar(TAG.scale);
    tag.position.set(...(TAG.middle.map(v => v * (1 - TAG.scale)) as [number, number, number]));
    return { air, gun, socket, tag, label: printer(tag) };
  });
  // (The bays' rails, still, drawn as one mesh a material: stillMerge.ts.)
  const rails: THREE.Mesh[] = [];
  scene.traverse(o => { if ((o as THREE.Mesh).isMesh && /^rail$/.test(o.parent?.name.replace(/_\d+$/, '') ?? '')) rails.push(o as THREE.Mesh); });
  mergeStill(scene, rails);
  return { scene, stands, money, stars, shelf, standsFile };
}

/** The tag card's size, px (their card: 130 × 23 mm, u along it, v from its top edge down), its colour (the file's
 * card, toned down from its white), its ink, the callsign's and the key number's sizes, px; the tag drawn larger than
 * the file's, about its middle (the file's 23 mm card is 8 px high on the screen: its print unread), and that middle, m. */
const TAG = { w: 1024, h: 181, card: '#cbbf9f', ink: '#14120e', name: 150, key: 96, scale: 1.5, middle: [0, -0.003, 0.165] } as const;

/** The cards' prints committed so far (a card's print lands a moment after its change: the whole shelf drawn again
 * then, shelf.ts). */
export const CARD_PRINTS = { count: 0 };

/** A card of the file's (`tag`, its `tag_card` material) made to take print: a canvas of `w` × `h` px as its map, lit by
 * the room only (the file's card glows a little, which washed its print out). Returns the canvas's pen, the card's
 * colour and ink, and `commit` to show what was drawn. */
export function createCardCanvas(tag: THREE.Object3D, w: number, h: number) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 8;
  for (const card of ownMaterials(tag, /^tag_card$/)) { card.map = map; card.color.set(0xffffff); card.emissive.set(0x000000); card.emissiveMap = null; card.roughness = 0.85; card.metalness = 0; }
  const g = canvas.getContext('2d')!;
  return {
    g, card: TAG.card, ink: TAG.ink,
    /** Text `t` printed in ink at (`x`, `y`), no wider than `max` (the kit's digits are a lighter cut than its
     * capitals: stroked as well, to one weight `weight` px). */
    print(t: string, x: number, y: number, max?: number, weight = 7) { g.fillText(t, x, y, max); g.lineWidth = weight; g.strokeText(t, x, y, max); },
    commit() { map.needsUpdate = true; CARD_PRINTS.count++; },
  };
}

/** How to print on bay tag `tag`: a callsign printed across it in the kit's stencil, its key number small at its left
 * edge (a label). */
function printer(tag: THREE.Object3D): (callsign: string, key: number) => Promise<void> {
  const pen = createCardCanvas(tag, TAG.w, TAG.h), g = pen.g;
  // (Blank and sent with the shelf's warm-up, behind the table: its first print in a battle made the texture then.)
  g.fillStyle = TAG.card; g.fillRect(0, 0, TAG.w, TAG.h); pen.commit();
  let printed = '';
  return async (callsign, key) => {
    if (printed === `${key}${callsign}`) return;
    printed = `${key}${callsign}`;
    await kitFace();
    g.fillStyle = TAG.card; g.fillRect(0, 0, TAG.w, TAG.h);
    g.fillStyle = g.strokeStyle = TAG.ink; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = `${TAG.key}px Kit`; g.textAlign = 'center'; pen.print(String(key), 62, TAG.h / 2 + 6);
    g.fillRect(120, 26, 6, TAG.h - 52);
    g.font = `${TAG.name}px Kit`; pen.print(callsign.toUpperCase(), (124 + TAG.w - 40) / 2, TAG.h / 2 + 6, TAG.w - 200);
    pen.commit();
  };
}

/** The kit's stencil face loaded (the page adds it on its own time, src/ui/kit.ts): waited for up to 10 s. */
export async function kitFace(): Promise<void> {
  const isIn = () => [...document.fonts].some(f => f.family.replace(/["']/g, '') === 'Kit' && f.status === 'loaded');
  for (let k = 0; k < 50 && !isIn(); k++) await new Promise(r => setTimeout(r, 200));
  await document.fonts.load(`${TAG.name}px Kit`, 'HOG 0123456789').catch(() => undefined);
}

/** The first material named `name` in `o`. */
function findMaterial(o: THREE.Object3D, name: string): THREE.MeshStandardMaterial | null {
  let found: THREE.MeshStandardMaterial | null = null;
  o.traverse(q => { const m = (q as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) if (!found && x.name === name) found = x as THREE.MeshStandardMaterial; });
  return found;
}

/** A stand of file group `name` at `x` along the shelf: its own wood, pips and ring, the ring filled by a TSL share along its U (from
 * 12 o'clock, clockwise); its band hidden. */
export function standOf(file: THREE.Group, name: string, x: number): StandParts {
  const group = file.getObjectByName(name)!.clone(true);
  group.position.set(x, 0, -0.02); group.visible = false;
  group.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
  const wood = ownMaterials(group, /^wood/);
  const pips = partsNamed(group, /^pip_\d$/) as THREE.Mesh[];
  const pipW = pips[0] ? new THREE.Box3().setFromObject(pips[0]).getSize(new THREE.Vector3()).x : PIP_W;
  pips.forEach(p => { p.material = (p.material as THREE.Material).clone(); p.scale.setScalar(Math.max(1, PIP_W / Math.max(1e-4, pipW))); });
  const fill = uniform(0), tint = uniform(new THREE.Color(0xfff6e6));
  const inlay = partsNamed(group, /^ring$/)[0] as THREE.Mesh, was = inlay.material as THREE.MeshStandardMaterial;
  const lit = step(uv().x, fill);
  const ring = new THREE.MeshStandardNodeMaterial({ roughness: was.roughness, metalness: was.metalness });
  ring.colorNode = mix(color(was.color), color(0x000000), lit);
  ring.emissiveNode = tint.mul(lit).mul(float(1.5));
  inlay.material = ring; inlay.layers.enable(RING_LAYER);
  const band = partsNamed(group, /^band$/)[0]!; band.visible = false;
  return { group, wood, fill, tint, pips, band, rod: partsNamed(group, /^rod$/)[0] ?? null, shells: partsNamed(group, /^shell_\d$/), ring: inlay };
}

/** An empty bay's recess: a shallow felt-lined dish, darker toward its rim (the lamp falling into it), in a thin
 * walnut collar standing just proud of the felt. */
function recess(felt: THREE.MeshStandardMaterial | null, walnut: THREE.MeshStandardMaterial | null): THREE.Group {
  const g = new THREE.Group(), r = SHELF.base;
  const shade = painted(128, 128, c => {
    const gr = c.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#c8c8c8'); gr.addColorStop(0.93, '#5a5a5a'); gr.addColorStop(1, '#2a2a2a');
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  });
  shade.colorSpace = THREE.NoColorSpace; shade.wrapS = shade.wrapT = THREE.ClampToEdgeWrapping;
  const lining = new THREE.MeshStandardMaterial({ color: felt ? felt.color.clone().multiplyScalar(0.72) : 0x1b2a20, map: felt?.map ?? null, roughness: 1, aoMap: shade, aoMapIntensity: 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(r * 0.96, 48).rotateX(-Math.PI / 2), lining);
  floor.position.y = 0.0006; floor.receiveShadow = true;
  // (The dish's wall: a short inward cone from the collar down to the floor, felt, catching the lamp on its far side.)
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.97, r * 0.9, 0.003, 48, 1, true), new THREE.MeshStandardMaterial({ color: lining.color, map: lining.map, roughness: 1, side: THREE.BackSide }));
  wall.position.y = 0.0018; wall.receiveShadow = true;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0026, 10, 64).rotateX(Math.PI / 2), walnut ?? new THREE.MeshStandardMaterial({ color: 0x4a2c17, roughness: 0.4 }));
  collar.position.y = 0.0016; collar.castShadow = collar.receiveShadow = true;
  g.add(floor, wall, collar); g.visible = false;
  return g;
}

/** The parts of stand `s` shown for its unit: the gun's stand for a gun, the aircraft's otherwise. */
export const shownPartsOf = (s: Stand, isGun: boolean): StandParts => (isGun ? s.gun : s.air);

/** Sets stand parts `p`'s ring to `share` of a turn (0: none), white while away, amber while reloading. */
export function setRing(p: StandParts, share: number, kind: 'away' | 'reload'): void {
  p.fill.value = share;
  p.tint.value.set(kind === 'away' ? 0xfff6e6 : 0xffb340);
}
