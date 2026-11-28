/**
 * The store, opened from an empty stand (a video game; the owner's brief of 2026-11-28, answer 17: "clicking an empty
 * stand opens the purchase; the choices appear as models"). A second walnut rail rises from behind the shelf, one bay
 * an item: each type that can be bought stands on its own stand as a desk model, with the rounds it comes with lit on
 * the stand's pips, and its callsign and price printed on the bay's card. What the money does not cover stands
 * unpainted, a dark grey kit, its price in red; with the money there but no place free, unpainted only. A press on a model buys it: it hops, and the bought
 * unit is on its way to the first empty stand (its ring filling white there). A press on an unpainted one shakes it. The
 * empty stand again, Escape, R, or a press anywhere else closes it; it closes itself when no stand is left empty.
 *
 * Drawn in a scene of its own (lit as the room is) by its own camera into a picture of its own, on a card in the view's
 * overlay just above the shelf's, at the shelf's own scale. No sentence anywhere (docs/HOUSE-RULES.md 0b). Drawing and
 * input only: the rules take the purchase (src/rules/battle.ts buy).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, texture, toneMapping } from 'three/tsl';
import type { AssetSpec } from '../../rules/battle';
import { deskModel } from '../table/deskModel';
import { cardCanvas, isGunOf, kitFace, lightRoom, modelOf, partsNamed, SEAT, SHELF, standOf, type StandParts } from './shelfScene';

/** One thing the store offers: the shop item's id, the asset type it gives, its price. */
export interface StoreItem { id: string; asset: AssetSpec; price: number }
/** How the money stands for an item this frame (the panels' model's shop, src/game/hudModel.ts). */
export interface StoreView { id: string; isAffordable: boolean; short: number }

/** The store's rail: its margin past the bays at each side, m; how long it takes to rise or sink, s; how high above
 * the shelf's bottom it stands when open, as a share of the shelf's height; a press's hop, m and s; a refusal's shake,
 * rad and s. */
export const STORE = { margin: 0.05, riseS: 0.22, lift: 0.9, hop: 0.03, hopS: 0.28, shake: 0.18, shakeS: 0.3 } as const;
/** The tag's print (as the bays'): its canvas, px; the callsign's and the price's sizes, px; their inks. */
const TAG = { w: 1024, h: 181, name: 118, price: 150, ink: '#14120e', short: '#a8281f', weight: 16 } as const;

/** How an item looks for its money: open to buy, short of money (its price in red), or full (no place free). */
export const lookOf = (v: StoreView | undefined): 'open' | 'short' | 'full' => (!v || v.isAffordable ? 'open' : v.short > 0 ? 'short' : 'full');

/** Whether the store's rail is shown: a share of its rise, eased (0 sunk behind the shelf, 1 risen). */
export const riseOf = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** What cannot be bought stands unpainted: a kit model in dark grey resin, its paint not yet on (a material of its own,
 * swapped in: the models' own paint ignores a change of colour). */
const RESIN = new THREE.MeshStandardMaterial({ color: 0x3b3c3a, roughness: 0.78, metalness: 0 });
/** A mesh's two paints: its own, and the resin (swapped). */
interface Paint { mesh: THREE.Mesh; own: THREE.Material | THREE.Material[]; dim: THREE.Material | THREE.Material[] }

/** One bay of the store: its item, its group, its stand, its model (once loaded) and its paints (its own and the resin), its tag's
 * printer, and its last press (time and kind). */
interface Bay { item: StoreItem; x: number; group: THREE.Object3D; stand: StandParts; model: THREE.Group | null; lit: Paint[]; print: (look: string) => Promise<void>; pressAt: number; isRefused: boolean; look: string }

/** The store in its own scene: its bays for `items` (aircraft first, then the guns), from 3D Models' files (`shelf`, the
 * stands' `standsFile`), lit by `env`. */
export function storeScene(items: readonly StoreItem[], shelf: THREE.Object3D, standsFile: THREE.Group, env: THREE.Texture) {
  const scene = new THREE.Scene(); lightRoom(scene, env);
  const sorted = [...items].sort((a, b) => Number(!a.asset.pass) - Number(!b.asset.pass));
  const width = sorted.length * SHELF.pitch;
  const bays: Bay[] = sorted.map((item, k) => {
    const x = -width / 2 + SHELF.pitch / 2 + k * SHELF.pitch, group = shelf.getObjectByName('shelf_bay')!.clone(true);
    group.position.set(x, 0, 0); group.traverse(q => { q.castShadow = q.receiveShadow = (q as THREE.Mesh).isMesh === true; });
    scene.add(group);
    const isGun = isGunOf(item.asset), stand = standOf(standsFile, isGun ? 'stand_gun' : 'stand_air', x);
    stand.group.visible = true; scene.add(stand.group);
    // (The rounds it comes with, lit on the stand's pips.)
    const rounds = item.asset.weapon.rounds;
    stand.pips.forEach((p, j) => { p.visible = j < Math.min(6, rounds); const m = p.material as THREE.MeshStandardMaterial; m.emissive.set(0xffc870); m.emissiveIntensity = 1.6; });
    stand.shells.forEach(q => { q.visible = true; });
    const tag = partsNamed(group, /^tag$/)[0]!;
    tag.scale.setScalar(1.5); tag.position.set(0, -0.003 * (1 - 1.5), 0.165 * (1 - 1.5));
    return { item, x, group, stand, model: null, lit: [], print: printer(tag, item), pressAt: -1e9, isRefused: false, look: '' };
  });
  return { scene, bays, width };
}

/** How to print on store bay tag `tag` for `item`: its callsign at the left, its price at the right, in red when the
 * money is short. */
function printer(tag: THREE.Object3D, item: StoreItem): (look: string) => Promise<void> {
  const pen = cardCanvas(tag, TAG.w, TAG.h), g = pen.g, name = item.asset.name.split(' ')[0]!.toUpperCase();
  return async look => {
    await kitFace();
    g.fillStyle = pen.card; g.fillRect(0, 0, TAG.w, TAG.h);
    g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.fillStyle = g.strokeStyle = TAG.ink; g.textAlign = 'left'; g.font = `${TAG.name}px Kit`;
    pen.print(name, 44, TAG.h / 2 + 6, TAG.w * 0.5, 7);
    g.fillStyle = g.strokeStyle = look === 'short' ? TAG.short : TAG.ink; g.textAlign = 'right'; g.font = `${TAG.price}px Kit`;
    pen.print(`$${item.price}`, TAG.w - 40, TAG.h / 2 + 6, TAG.w * 0.44, TAG.weight);
    pen.commit();
  };
}

/** Bay `b`'s desk model loaded and stood on its stand, its meshes given their resin as well. */
export async function seat(b: Bay, renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  const id = modelOf(b.item.asset), isGun = isGunOf(b.item.asset);
  const g = id ? await deskModel(id, SHELF.pitch * (isGun ? 0.95 : SHELF.unit)) : null;
  if (!g) return;
  g.traverse(q => {
    const mesh = q as THREE.Mesh;
    if (!mesh.isMesh) return;
    b.lit.push({ mesh, own: mesh.material, dim: Array.isArray(mesh.material) ? mesh.material.map(() => RESIN) : RESIN });
  });
  g.position.set(b.x, isGun ? SEAT.gun : SEAT.air, -0.02); g.rotation.set(0.08, -0.45, isGun ? 0 : 0.12);
  // (Both paints' pipelines built in the background, never a frame's stall when the money changes; then the paint its
  // look asks for.)
  scene.add(g);
  for (const isLit of [false, true]) { paint(b, isLit); await renderer.compileAsync(scene, camera).catch(() => undefined); }
  paint(b, b.look === 'open' || !b.look);
  b.model = g;
}

/** Bay `b`'s model in its own paint (`isLit`) or unpainted. */
function paint(b: Bay, isLit: boolean): void {
  for (const p of b.lit) p.mesh.material = isLit ? p.own : p.dim;
}
/** Bay `b` for money view `v` at time `now`, s: unpainted when it cannot be bought, its tag reprinted when that changes,
 * a press's hop or a refusal's shake; whether it still moves. */
export function showBay(b: Bay, v: StoreView | undefined, now: number): boolean {
  const look = lookOf(v);
  if (look !== b.look) {
    b.look = look; void b.print(look);
    paint(b, look === 'open');
  }
  const g = b.model;
  if (!g) return false;
  const age = now - b.pressAt, isGun = isGunOf(b.item.asset), seatY = isGun ? SEAT.gun : SEAT.air;
  const hop = !b.isRefused && age < STORE.hopS ? Math.sin((age / STORE.hopS) * Math.PI) * STORE.hop : 0;
  const shake = b.isRefused && age < STORE.shakeS ? Math.sin((age / STORE.shakeS) * Math.PI * 6) * STORE.shake * (1 - age / STORE.shakeS) : 0;
  g.position.y = seatY + hop; g.rotation.y = -0.45 + shake;
  return age < Math.max(STORE.hopS, STORE.shakeS);
}

/** The store's own camera, picture and card: the card a share of the shelf's view's height tall, `aspect` wide over
 * high. */
export function storeCard(aspect: number) {
  const camera = new THREE.PerspectiveCamera(9.6, aspect, 0.1, 20);
  camera.position.set(0, 1.45, 2.14); camera.lookAt(0, 0.075, 0); camera.updateMatrixWorld();
  const picture = new THREE.RenderTarget(64, 64, { samples: 4, type: THREE.HalfFloatType, depthBuffer: true });
  const plane = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), uvs = plane.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < uvs.count; k++) uvs.setY(k, 1 - uvs.getY(k));
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false });
  const shot = texture(picture.texture);
  mat.colorNode = toneMapping(THREE.ACESFilmicToneMapping, float(1), shot.rgb);
  mat.opacityNode = shot.a;
  const card = new THREE.Mesh(plane, mat);
  card.renderOrder = 8; card.visible = false;
  return { camera, picture, card };
}
