/**
 * The depot on the sand table (a video game's chapter screen): its place, each unit type in its compartment of the
 * sunken display case (displayCase.ts) with its label, and the held pose of the unit whose upgrade tree is up.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { ChapterModel, OfferTile } from '../../game/outerModel';
import { STAND_MODEL_OF } from '../../render/units/modelIds';
import { TYPEFACE, INK, type Painted, type Pen } from './tableArt';
import type { Bay } from './displayCase';
import { aimParts, spinParts, type Moving } from '../shelf/unitParts';
import { AIM, FLY, holdPose, pose, REST } from '../shelf/shelfMotion';

/** The depot's middle on the table (z, m): the display case's footprint is centred on it (caseLayout.ts). */
export const SHELF = { z: 0.74 } as const;

/** The depot's width over a relief `reliefW` m wide: flush with its plinth's edges (the owner, 2026-12-08: the sand
 * map and the depot share one centre line, their edges flush), m. */
export const matWidth = (reliefW: number): number => reliefW + 0.08;

/** A unit type in the case: its tile, its compartment (displayCase.ts), its model, its label's painting; when it was
 * bought; whether it is a gun, its rod's top (the case's frame), and the height its model stands at on
 * it, m; its
 * moving parts, and how far it is held up (its tree up, 0 to 1). */
export interface Shelved { tile: OfferTile; bay: Bay; k: number; spin: THREE.Group; unit: THREE.Group | null; tag: Painted; hit: THREE.Object3D; boughtAt: number; isGun: boolean; rodY: number; seat: number; parts: Moving | null; hold: number }

/** The held pose of the unit whose upgrade tree is up (the battle shelf's pick, shelfMotion.ts holdPose). */
const HELD = pose();
/** The model, the short name and the unit type (its asset row's id: its upgrade tree's) of stand `o`. */
export function offerLook(o: OfferTile): { model?: string; name: string; unit: string } {
  const unit = o.id, model = STAND_MODEL_OF[unit];
  return { ...(model ? { model } : {}), name: unit.replace(/-/g, ' ').toUpperCase(), unit };
}

/** The shelf's stands of model `m`: one per unit type, the chapter's start then its shop's (outerModel.ts). */
export const standsOf = (m: ChapterModel): OfferTile[] => m.offers;

/** A price too dear: the price's ink faded into the tag's paper (the owner, 2026-12-07: unaffordable prices dim). */
const PRICE_DIM = 'rgba(35,32,26,0.22)';

/** An offer's label on the case's beam: its name and its price, dimmed when too dear (the money on the chapter card is
 * printed in the same face and ink: chapterCard.ts); a green tick once bought; a padlock and no price while locked
 * (`isLocked`). */
export function drawOfferTag(p: Pen, o: OfferTile, k: number, isLocked = false): void {
  const look = offerLook(o), ink = o.isHad || o.canBuy ? INK.dark : PRICE_DIM;
  p.ground('#e3d9bc', 0.08, k + 11);
  p.text(look.name, 22, 62, 78, INK.dark, TYPEFACE.name, 'left', { most: 520 });
  if (isLocked) p.glyph('lock', p.w - 84, 128, 110, INK.dark);
  else if (o.isHad) { p.glyph('tick', p.w - 84, 132, 120, INK.green); p.g.strokeStyle = INK.green; p.g.lineWidth = 9; p.g.beginPath(); p.g.arc(p.w - 84, 130, 66, 0, 7); p.g.stroke(); }
  else p.text(`${o.price}`, p.w - 24, 142, 118, ink, TYPEFACE.num, 'right');
}

/** Stand `s`'s unit picked (`on`: its tree up) or let go, at `t` s, `dt` since the last frame: an aircraft lifts off
 * and flies in place, its propellers turning; a gun traverses and raises its barrel (the battle shelf's pick,
 * shelfMotion.ts and unitParts.ts, shared). */
export const hold = (s: Shelved, on: boolean, t: number, dt: number) => {
  if (!s.unit || !s.parts || (!on && s.hold === 0)) return;
  s.hold = Math.min(1, Math.max(0, s.hold + (on ? dt : -dt) / (s.isGun ? AIM.s : FLY.liftS)));
  if (s.isGun) { aimParts(s.parts, s.hold); return; }
  holdPose(s.hold, t, HELD);
  s.unit.position.y = s.seat + HELD.y;
  s.unit.rotation.set(HELD.pitch - REST.pitch, HELD.yaw - REST.yaw, HELD.roll - REST.roll);
  spinParts(s.parts, dt * s.hold);
};
