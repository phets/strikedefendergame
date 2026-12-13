/**
 * The store, opened from an empty stand (a video game; the owner's brief of 2026-11-28, answer 17: "clicking an empty
 * stand opens the purchase; the choices appear as models"). A second olive rail with its foam (foamBed.ts, the owner's
 * "olive rail, foam, DYMO" of 2026-12-11) rises from behind the shelf, one bay an item: each type that can be bought
 * lies in its own cut-out as a desk model, with the rounds it comes with lit as dots in front, and its callsign and price
 * on the bay's DYMO label. What the money does not cover keeps its livery but sinks into its foam, its dots out, its
 * label on red tape; with the money there but no place free, sunk and unlit only. A press on a model buys it: it hops,
 * and the bought unit is on its way to the first empty cut-out (the projector's light running round it there). A press
 * on a sunk one shakes it. The empty cut-out again, Escape, R, or a press anywhere else closes it; it closes itself when
 * no cut-out is left empty. Time stands still while it is open.
 *
 * Drawn in a scene of its own (lit as the room is) by its own camera into a picture of its own, on a card in the view's
 * overlay just above the shelf's, 1.4 times the shelf's scale (it is there for a moment: its prices read at 1366 x 768). No sentence anywhere (docs/HOUSE-RULES.md 0b). Drawing and
 * input only: the rules take the purchase (src/rules/shop.ts buy).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, texture, toneMapping } from 'three/tsl';
import { chargesOf, type AssetSpec } from '../../rules/spec';
import { deskModel } from '../table/deskModel';
import { cutOutOf, drawPicture, isGunOf, lightRoom, modelOf, partsNamed, SHELF, type StandParts } from './shelfScene';
import { BED, foamSlab, layInCutOut, paintModules, plainFloor, sharedFoam } from './foamBed';
import { CUT } from './cutOut';
import { dymoLabel } from './dymo';
import { REST } from './shelfMotion';
import { collectingPipelines } from '../../render/core/rendererInternals';

/** One thing the store offers: the shop item's id, the asset type it gives, its price. */
export interface StoreItem { id: string; asset: AssetSpec; price: number }
/** How the money stands for an item this frame (the panels' model's shop, src/game/hudModel.ts). */
export interface StoreView { id: string; isAffordable: boolean; short: number }

/** The store's rail: its margin past the bays at each side, m; its scale over the shelf's; how long it takes to rise
 * or sink, s; how much of the shelf's height it overlaps when open; a press's hop, m and s; a refusal's shake, rad and
 * s; how far a model it cannot buy sinks into its foam (an aircraft's, a gun's), m, and how fast, m/s. */
export const STORE = { margin: 0.05, scale: 1.4, riseS: 0.22, overlap: 0.12, hop: 0.03, hopS: 0.28, shake: 0.18, shakeS: 0.3, sink: { air: 0.009, gun: 0.006 }, sinkRate: 0.08 } as const;
/** The label's scale over the file's card; the tape a price the money does not cover is pressed in. */
const TAG = { scale: 1.75, short: '#7a1712' } as const;

/** How an item looks for its money: open to buy, short of money (its price in red), or full (no place free). */
export const lookOf = (v: StoreView | undefined): 'open' | 'short' | 'full' => (!v || v.isAffordable ? 'open' : v.short > 0 ? 'short' : 'full');

/** Whether the store's rail is shown: a share of its rise, eased (0 sunk behind the shelf, 1 risen). */
export const riseOf = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** One bay of the store: its item, its group, its cut-out's dressing, its model (once loaded), how far it has sunk, m,
 * its label's printer, and its last press (time and kind). */
interface Bay { item: StoreItem; x: number; group: THREE.Object3D; stand: StandParts; model: THREE.Group | null; sunk: number; print: (look: string) => void; pressAt: number; isRefused: boolean; look: string }

/** The store's lights (lightRoom's), made once a page and moved into each store's scene: three keys a lit material's
 * shaders by its lights' ids (its LightsNode), so a store lit by lights of its own built its every material again in
 * each battle (23 shaders, 262 ms in geisa-1's first seconds on the 3070, 2026-12-09), the warm-up behind the splash
 * (shelf.ts loadShelf) building none of them. One store stands at a time. (Its rail's, foam's and floor's materials
 * are shared the same way: foamBed.ts.) */
let storeLights: THREE.Object3D[] | null = null;

/** The store in its own scene: its bays for `items` (aircraft first, then the guns), from 3D Models' files (`shelf`, the
 * stands' `standsFile` for a gun's shells), lit by `env`: the rail olive, foam laid in it with a cut-out an item. */
export function storeScene(items: readonly StoreItem[], shelf: THREE.Object3D, standsFile: THREE.Group, env: THREE.Texture) {
  const scene = new THREE.Scene();
  if (!storeLights) { const lit = new THREE.Scene(); lightRoom(lit, env); storeLights = [...lit.children]; }
  scene.environment = env; scene.environmentIntensity = 0.45; scene.add(...storeLights);
  const sorted = [...items].sort((a, b) => Number(!a.asset.pass) - Number(!b.asset.pass));
  const width = sorted.length * SHELF.pitch, shells = partsNamed(standsFile.getObjectByName('stand_gun')!, /^shell_\d$/);
  const bays: Bay[] = sorted.map((item, k) => {
    const x = -width / 2 + SHELF.pitch / 2 + k * SHELF.pitch, group = shelf.getObjectByName('shelf_bay')!.clone(true);
    group.position.set(x, 0, 0); group.traverse(q => { q.castShadow = q.receiveShadow = (q as THREE.Mesh).isMesh === true; });
    scene.add(group);
    const isGun = isGunOf(item.asset), stand = cutOutOf(x, isGun ? shells : [], true);
    stand.group.visible = true; scene.add(stand.group);
    // (The charges it comes with, lit as dots in front of its cut-out; none for a unit with one charge.)
    const rounds = chargesOf(item.asset) > 1 ? chargesOf(item.asset) : 0;
    stand.pips.forEach((p, j) => { p.visible = j < Math.min(6, rounds); const m = p.material as THREE.MeshStandardMaterial; m.emissive.set(0xffc870); m.emissiveIntensity = 1.6; });
    const tag = partsNamed(group, /^tag$/)[0]!;
    tag.scale.setScalar(TAG.scale); tag.position.set(0, -0.003 * (1 - TAG.scale), 0.165 * (1 - TAG.scale) + 0.003);
    return { item, x, group, stand, model: null, sunk: 0, print: printer(tag, item), pressAt: -1e9, isRefused: false, look: '' };
  });
  paintModules(scene, plainFloor());
  scene.updateMatrixWorld(true);
  const bed = new THREE.Box3();
  scene.traverse(o => { if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).name === 'foam floor') bed.expandByObject(o); });
  if (!bed.isEmpty()) scene.add(foamSlab(bed, bays.map(b => ({ x: b.x, z: CUT.z, halfW: CUT.halfW, halfD: CUT.halfD, r: CUT.r })), sharedFoam()));
  return { scene, bays, width };
}

/** How to press store bay label `tag` for `item`: its callsign and price, on red tape when the money is short. */
function printer(tag: THREE.Object3D, item: StoreItem): (look: string) => void {
  const label = dymoLabel(tag), name = item.asset.name.split(' ')[0]!.toUpperCase();
  return look => label.print(`${name} $${item.price}`, look === 'short' ? TAG.short : undefined);
}

/** Bay `b`'s desk model loaded and laid in its cut-out, its pipelines built in the background. */
export async function seatUnit(b: Bay, renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  const id = modelOf(b.item.asset), isGun = isGunOf(b.item.asset);
  const g = id ? await deskModel(id, SHELF.pitch * (isGun ? 0.95 : SHELF.unit)) : null;
  if (!g) return;
  layInCutOut(g);
  g.position.set(b.x, BED.floor, CUT.z); g.rotation.set(REST.pitch, REST.yaw, REST.roll);
  scene.add(g);
  await renderer.compileAsync(scene, camera).catch(() => undefined);
  b.model = g;
}

/** How far an item sinks into its foam for its look: none when it can be bought, its sink otherwise, m. */
export const sinkOf = (look: 'open' | 'short' | 'full', isGun: boolean): number => (look === 'open' ? 0 : STORE.sink[isGun ? 'gun' : 'air']);
/** Bay `b` for money view `v` at time `now`, s (`dt` since the last): sunk and its dots out when it cannot be bought,
 * its label pressed again when that changes, a press's hop or a refusal's shake; whether it still moves. */
export function showBay(b: Bay, v: StoreView | undefined, now: number, dt: number): boolean {
  const look = lookOf(v), isGun = isGunOf(b.item.asset);
  if (look !== b.look) {
    b.look = look; b.print(look);
    for (const p of b.stand.pips) { const m = p.material as THREE.MeshStandardMaterial; m.emissiveIntensity = look === 'open' ? 1.6 : 0; }
  }
  const g = b.model;
  if (!g) return false;
  const to = sinkOf(look, isGun), step = STORE.sinkRate * dt;
  b.sunk = Math.abs(to - b.sunk) <= step ? to : b.sunk + Math.sign(to - b.sunk) * step;
  const age = now - b.pressAt;
  const hop = !b.isRefused && age < STORE.hopS ? Math.sin((age / STORE.hopS) * Math.PI) * STORE.hop : 0;
  const shake = b.isRefused && age < STORE.shakeS ? Math.sin((age / STORE.shakeS) * Math.PI * 6) * STORE.shake * (1 - age / STORE.shakeS) : 0;
  g.position.y = BED.floor - b.sunk + hop; g.rotation.y = REST.yaw + shake;
  return age < Math.max(STORE.hopS, STORE.shakeS) || b.sunk !== to;
}

/** The store's card's aspect for a store `width` wide, m: at the shelf's own scale, the shelf's camera's view as high at
 * its target, over the store's width and its margins. */
export function storeAspect(width: number): number {
  const high = 2 * new THREE.Vector3(0, 1.45, 2.14).distanceTo(new THREE.Vector3(0, 0.075, 0)) * Math.tan((9.6 * Math.PI) / 360);
  return (width + 2 * STORE.margin) / high;
}

/** The store's every shader built behind the splash (src/game/startup.ts), so the battle's store builds none: a store
 * for every kind of `assets`, from the shelf's `files`, each unit seated on its stand (seatUnit), then drawn once into
 * its picture as the battle draws it, its pipelines made by the GPU's compiler and waited for; all let go after (the
 * kept lights and rings, and the desk models, stay: they are shared). */
export async function warmStore(renderer: THREE.WebGPURenderer, files: { shelf: THREE.Object3D; standsFile: THREE.Group; env: THREE.Texture }, assets: readonly AssetSpec[]): Promise<void> {
  const { scene, bays, width } = storeScene(assets.map(a => ({ id: a.id, asset: a, price: 0 })), files.shelf, files.standsFile, files.env);
  const { camera, picture, card } = storeCard(storeAspect(width));
  try {
    await Promise.all(bays.map(b => seatUnit(b, renderer, scene, camera)));
    const made: Promise<unknown>[] = [];
    collectingPipelines(renderer, made, () => drawPicture(renderer, picture, scene, camera));
    await Promise.all(made).catch(() => undefined);
  } finally {
    picture.dispose(); card.geometry.dispose(); (card.material as THREE.Material).dispose();
  }
}

/** The store's own camera, picture and card: the card a share of the shelf's view's height tall, `aspect` wide over
 * high. */
export function storeCard(aspect: number) {
  const camera = new THREE.PerspectiveCamera(9.6, aspect, 0.1, 20);
  camera.position.set(0, 1.45, 2.14); camera.lookAt(0, 0.075, 0); camera.updateMatrixWorld();
  const picture = new THREE.RenderTarget(64, 64, { samples: 4, type: THREE.HalfFloatType, depthBuffer: true });
  const plane = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), uvs = plane.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < uvs.count; k++) uvs.setY(k, 1 - uvs.getY(k));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false });
  const shot = texture(picture.texture);
  material.colorNode = toneMapping(THREE.ACESFilmicToneMapping, float(1), shot.rgb);
  material.opacityNode = shot.a;
  const card = new THREE.Mesh(plane, material);
  card.renderOrder = 8; card.visible = false;
  return { camera, picture, card };
}
