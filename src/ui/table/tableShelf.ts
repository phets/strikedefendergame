/**
 * The depot's shelf on the sand table (a video game's chapter screen): its place, its walnut stands (the battle
 * shelf's own) with their ring inlays, each stand's unit type and tag, and the held pose of the unit whose upgrade
 * tree is up.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { ChapterModel, OfferTile } from '../../game/outerModel';
import { loaded } from './deskModel';
import { STAND_MODEL_OF } from '../../render/units/modelIds';
import { TYPEFACE, INK, type Painted, type Pen } from './tableArt';
import { CHAPTER_CARD } from './chapterCard';
import { aimParts, spinParts, type Moving } from '../shelf/unitParts';
import { AIM, FLY, holdPose, pose, REST } from '../shelf/shelfMotion';

/** The shelf's middle (z), and the room the stands' sizes are measured for (x from, x to: nine stands' tags 0.207 m
 * wide, a stand per unit type, the owner, 2026-11-30). All m. Where they stand: `shelfRow`. */
export const SHELF = { z: 0.74, x0: -0.86, x1: 0.98 } as const;

/** The green mat's width over a relief `reliefW` m wide: flush with its plinth's edges (the owner, 2026-12-08: the
 * sand map and the mat share one centre line, their edges flush), m. */
export const matWidth = (reliefW: number): number => reliefW + 0.08;

/** The shelf's row on a mat `matW` m wide centred on the map: the chapter card at its left, then `n` stands, at their
 * sizes of today (`gap`: the spacing their models and tags are sized by), with even spaces between them and at both
 * ends. The card's and each stand's middle (x, m), and whether they fit at those sizes (`fits`; else they overlap). */
export function shelfRow(matW: number, n: number): { cardX: number; standX: number[]; gap: number; tagW: number; fits: boolean } {
  const gap = Math.min(0.36, (SHELF.x1 - SHELF.x0) / Math.max(1, n - 1)), tagW = Math.min(0.26, gap * 0.9);
  const free = matW - CHAPTER_CARD.wM - n * tagW, space = free / (n + 2), left = -matW / 2;
  const standX = Array.from({ length: n }, (_, k) => left + 2 * space + CHAPTER_CARD.wM + k * (tagW + space) + tagW / 2);
  return { cardX: left + space + CHAPTER_CARD.wM / 2, standX, gap, tagW, fits: free >= 0 };
}

/** The price tags in front of the stands, and the chapter card that stands with them (the same lean, card, height
 * over the felt and line on it: the owner, 2026-12-07): its lean back, rad; its middle's height over the felt and its
 * place in front of the shelf's middle, m; its height, thickness, paper, roughness and corner, m. */
export const TAG = { tilt: 1.05, lift: 0.03, z: 0.15, h: 0.09, depth: 0.008, paper: 0xd9d0b4, rough: 0.95, r: 0.003 } as const;

/** An offer on the shelf: its tile, the turning stand, its model, its stand's ring inlay, its tag and its lamp; when it was bought. */
export interface Shelved { tile: OfferTile; spin: THREE.Group; unit: THREE.Group | null; ring: THREE.MeshStandardMaterial; tag: Painted; lamp: THREE.Mesh; hit: THREE.Object3D; boughtAt: number; isGun: boolean; seat: number; parts: Moving | null; hold: number }

/** The walnut stands, the battle shelf's own (3D models' packed/props/stands.glb): the owner's "wood everywhere". */
const STANDS = new URL('../../../packed/props/stands.glb', import.meta.url).href;
/** The held pose of the unit whose upgrade tree is up (the battle shelf's pick, shelfMotion.ts holdPose). */
const HELD = pose();
/** The ring inlay's colours on a depot stand: near-black enamel, gold once the offer is bought. */
export const RING = { open: 0x0f0f0e, had: 0xa8842e } as const;

/** A walnut stand for the depot, an aircraft's (with its short rod) or a gun's, standing on y = 0: the battle's parts
 * (the ammunition pips, the mourning band, the gun's shell rack) hidden; its ring inlay given a material of its own (the
 * table's, freed with it), to turn gold once bought. `seat`: the height its model stands at. */
export async function depotStand(isGun: boolean): Promise<{ stand: THREE.Object3D; ring: THREE.MeshStandardMaterial; seat: number }> {
  const stand = (await loaded(STANDS)).getObjectByName(isGun ? 'stand_gun' : 'stand_air')!.clone(true);
  stand.position.set(0, 0, 0);
  // (Both stands' parts share their names in the file; three's loader makes the second's unique, "ring_1", "pip_2_1".)
  const part = (name: string) => stand.children.find(o => o.name === name || o.name.startsWith(`${name}_`) && /^\d+$/.test(o.name.slice(name.length + 1)))!;
  stand.traverse(o => {
    if (/^(pip_\d|band|rack|shell_\d)(_\d+)?$/.test(o.name)) o.visible = false;
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  const inlay = part('ring') as THREE.Mesh, ring = (inlay.material as THREE.MeshStandardMaterial).clone();
  // (Kept where the table's freeing finds the copies it made of a model file's materials: sceneMemory.ts `freeScene`.)
  inlay.material = ring; (inlay.userData as { dark?: THREE.Material }).dark = ring;
  return { stand, ring, seat: part('seat').position.y };
}

/** The model, the short name and the unit type (its asset row's id: its upgrade tree's) of stand `o`. */
export function offerLook(o: OfferTile): { model?: string; name: string; unit: string } {
  const unit = o.id, model = STAND_MODEL_OF[unit];
  return { ...(model ? { model } : {}), name: unit.replace(/-/g, ' ').toUpperCase(), unit };
}

/** The shelf's stands of model `m`: one per unit type, the chapter's start then its shop's (outerModel.ts). */
export const standsOf = (m: ChapterModel): OfferTile[] => m.offers;

/** A price too dear: the price's ink faded into the tag's paper (the owner, 2026-12-07: unaffordable prices dim). */
const PRICE_DIM = 'rgba(35,32,26,0.22)';

/** An offer's tag: its name and its price, dimmed when too dear (the money on the chapter card is printed in the same
 * face and ink: chapterCard.ts); a green tick once bought. */
export function drawOfferTag(p: Pen, o: OfferTile, k: number): void {
  const look = offerLook(o), ink = o.isHad || o.canBuy ? INK.dark : PRICE_DIM;
  p.ground('#e3d9bc', 0.08, k + 11);
  p.text(look.name, 22, 62, 78, INK.dark, TYPEFACE.name, 'left', { most: 520 });
  if (o.isHad) { p.glyph('tick', p.w - 84, 132, 120, INK.green); p.g.strokeStyle = INK.green; p.g.lineWidth = 9; p.g.beginPath(); p.g.arc(p.w - 84, 130, 66, 0, 7); p.g.stroke(); }
  else p.text(`${o.price}`, p.w - 24, 142, 118, ink, TYPEFACE.num, 'right');
}

/** A model dimmed (too dear: its materials swapped for darkened copies) or put back. */
export const dim = (unit: THREE.Group | null, on: boolean) => unit?.traverse(o => {
  const mesh = o as THREE.Mesh, kept = mesh.userData as { lit?: THREE.Material; dark?: THREE.Material };
  if (!mesh.isMesh || Array.isArray(mesh.material)) return;
  kept.lit ??= mesh.material;
  if (on && !kept.dark) { const d = kept.lit.clone() as THREE.MeshStandardMaterial; if (d.color) d.color.multiplyScalar(0.12); kept.dark = d; }
  mesh.material = on ? kept.dark! : kept.lit;
});

/** Stand `s`'s unit picked (`on`: its tree up) or let go, at `t` s, `dt` since the last frame: an aircraft lifts off
 * and flies in place, its propellers turning; a gun traverses and raises its barrel (the battle shelf's pick,
 * shelfMotion.ts and unitParts.ts, shared). */
export const hold = (s: Shelved, on: boolean, t: number, dt: number) => {
  if (!s.unit || !s.parts || (!on && s.hold === 0)) return;
  s.hold = Math.min(1, Math.max(0, s.hold + (on ? dt : -dt) / (s.isGun ? AIM.s : FLY.liftS)));
  if (s.isGun) { aimParts(s.parts, s.hold); return; }
  holdPose(s.hold, t, HELD);
  s.unit.position.y = s.seat + HELD.y;
  s.unit.rotation.set(0.12 + HELD.pitch - REST.pitch, HELD.yaw - REST.yaw, HELD.roll - REST.roll);
  spinParts(s.parts, dt * s.hold);
};
