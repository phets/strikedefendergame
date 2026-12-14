/**
 * The store, opened from an empty slot (a video game; the owner's brief of 2026-11-28, answer 17: "clicking an empty
 * stand opens the purchase; the choices appear as models"; his ruler of 2026-12-14, round 7: the purchase is the
 * ruler's bottom leaf, ruler.ts). The leaf slides out from under the ruler, one bay an item: each type that can be
 * bought stands on it as its desk model in grey primer (unbuilt: not yet ours), its price on DYMO tape in front of it,
 * black where the money covers it, red where it does not. A press on a model buys it: it hops, and is carried into the
 * first empty slot; the leaf slides back under. A press on one the money does not cover shakes it. The empty slot
 * again, Escape, R, or a press anywhere else closes it; it closes itself when no slot is left empty. Time stands still
 * while it is open.
 *
 * Drawn in the ruler's own scene and picture (shelf.ts). No sentence anywhere (docs/HOUSE-RULES.md 0b). Drawing and
 * input only: the rules take the purchase (src/rules/shop.ts buy).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { AssetSpec } from '../../rules/spec';
import { deskModel } from '../table/deskModel';
import { isGunOf, modelOf, SHELF } from './shelfScene';
import { layInCutOut } from './foamBed';
import { REST } from './shelfMotion';

/** One thing the store offers: the shop item's id, the asset type it gives, its price. */
export interface StoreItem { id: string; asset: AssetSpec; price: number }
/** How the money stands for an item this frame (the panels' model's shop, src/game/hudModel.ts). */
export interface StoreView { id: string; isAffordable: boolean; short: number }

/** The store's leaf: how long it takes to slide out or back, s; a press's hop, m and s; a refusal's shake, rad and s;
 * how far a model it cannot buy would sink (an aircraft's, a gun's; none on the ruler), m; how long a bought model takes
 * to be carried into its slot, s. */
export const STORE = { riseS: 0.45, hop: 0.03, hopS: 0.28, shake: 0.18, shakeS: 0.3, sink: { air: 0.009, gun: 0.006 }, carryS: 0.55 } as const;

/** How an item looks for its money: open to buy, short of money (its price in red), or full (no place free). */
export const lookOf = (v: StoreView | undefined): 'open' | 'short' | 'full' => (!v || v.isAffordable ? 'open' : v.short > 0 ? 'short' : 'full');

/** The leaf's open share, eased (0 shut under the ruler, 1 out). */
export const riseOf = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** One bay of the store: its item, its place along the leaf, its model (once loaded), its last press (time and kind),
 * its look. */
export interface Bay { item: StoreItem; x: number; model: THREE.Group | null; pressAt: number; isRefused: boolean; look: string }

/** The kinds for sale in grey primer, one material for them all (one shader: built behind the table, shelf.ts). */
const PRIMER = new THREE.MeshStandardMaterial({ color: 0x45443f, roughness: 0.85, metalness: 0, name: 'primer' });

/** The bays for `items` (aircraft first, then the guns), at `xOf(k)` along the purchase leaf. */
export function baysOf(items: readonly StoreItem[], xOf: (k: number) => number): Bay[] {
  return [...items].sort((a, b) => Number(!a.asset.pass) - Number(!b.asset.pass)).map((item, k) => ({ item, x: xOf(k), model: null, pressAt: -1e9, isRefused: false, look: '' }));
}

/** Bay `b`'s desk model loaded in primer and stood on the leaf `leaf` at its place (`z` across it), its pipelines
 * built in the background. */
export async function seatUnit(b: Bay, leaf: THREE.Object3D, z: number, renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  const id = modelOf(b.item.asset), isGun = isGunOf(b.item.asset);
  const g = id ? await deskModel(id, SHELF.pitch * (isGun ? 0.95 : SHELF.unit)) : null;
  if (!g) return;
  layInCutOut(g);
  g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = PRIMER; m.castShadow = m.receiveShadow = true; } });
  g.position.set(b.x, 0, z); g.rotation.set(REST.pitch, REST.yaw, REST.roll);
  leaf.add(g);
  await renderer.compileAsync(scene, camera).catch(() => undefined);
  b.model = g;
}

/** How far an item sinks for its look: none on the ruler's leaf (its price's tape says it), m. */
export const sinkOf = (look: 'open' | 'short' | 'full', isGun: boolean): number => (look === 'open' ? 0 : STORE.sink[isGun ? 'gun' : 'air']);
/** Bay `b` for money view `v` at time `now`, s: a press's hop or a refusal's shake; whether it still moves. */
export function showBay(b: Bay, v: StoreView | undefined, now: number): boolean {
  b.look = lookOf(v);
  const g = b.model;
  if (!g) return false;
  const age = now - b.pressAt;
  const hop = !b.isRefused && age < STORE.hopS ? Math.sin((age / STORE.hopS) * Math.PI) * STORE.hop : 0;
  const shake = b.isRefused && age < STORE.shakeS ? Math.sin((age / STORE.shakeS) * Math.PI * 6) * STORE.shake * (1 - age / STORE.shakeS) : 0;
  g.position.y = hop; g.rotation.y = REST.yaw + shake;
  return age < Math.max(STORE.hopS, STORE.shakeS);
}

/** The store's every shader built behind the splash: one primer mesh, shown for the shelf's warm-up draw. */
export function primerWarm(): THREE.Mesh { const m = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), PRIMER); m.name = 'primer warm'; return m; }
