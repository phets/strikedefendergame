/**
 * The targets marked by hand in place of the bullseyes (the table-kit mock-ups `?calllook=pencil|sticker`, in the
 * strike video game; the owner's list of 2026-12-10, "Stamped Ink or Wax Circles"), on the ground under each unit a
 * bullseye would mark (src/ui/columnMarks.ts bullseye):
 *
 * - **pencil:** a grease-pencil ring drawn round the unit in one stroke, its ends overrunning, in the threat's colour;
 *   where the call would hit it, a cross through it (bold where it would hit the side, a single stroke the front).
 * - **sticker:** a round red acetate sticker pressed on the ground over the unit: see-through red, a printed ring and
 *   cross-hair on it, its edge darker, a glint of light along it, and where the call would hit, a white printed ring
 *   round it (side) or a grey one (front).
 *
 * @module
 */
import type { MarkLayer, Pt } from '../../render/marks/markLayer';
import type { HitSide } from '../bullseyePlate';

/** The pencil: the stroke's width, px; how far the ring overruns, turns; its wobble, a share of the radius; the wax's
 * darkening of the threat colour. */
const WAX = { px: 4.2, overrun: 0.12, wobble: 0.07, shade: 0.8, grow: 1.2 } as const;
/** The sticker: its red, its strength, the printed ink, the glint. */
const STICKER = { red: '226,28,22', fill: 0.42, edge: '120,8,6', print: '120,10,8', glint: '255,246,236' } as const;

/** `rgb` darkened by `k`. */
const shade = (rgb: string, k: number) => rgb.split(',').map(c => Math.round(Number(c) * k)).join(',');

/** A grease-pencil ring round `at` (m), `radius` m, its start turned `turn` (so neighbours differ), in `rgb`; and the
 * call's cross through it where `hit` says it would hit. */
export function pencilTarget(layer: MarkLayer, at: Pt, radius: number, rgb: string, alpha: number, turn: number, hit: HitSide | null | undefined, facing?: number): void {
  const wax = shade(rgb, WAX.shade), n = 30, pts: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const t = turn + (k / n) * (1 + WAX.overrun), a = 2 * Math.PI * t;
    // (A hand's ring: a little egg-shaped, drifting out as it closes, so its ends pass each other.)
    const r = radius * WAX.grow * (0.86 + WAX.wobble * Math.sin(a * 2 + turn * 7) + 0.1 * (k / n));
    pts.push({ x: at.x + Math.sin(a) * r, y: at.y + Math.cos(a) * r });
  }
  layer.ground.polyline(pts, { rgb: wax, alpha, width: WAX.px, casing: 0.6, under: 0.18, keep: true, whole: true });
  // (Where its hit has a side: the front quarter gone over again, pressed harder, the armour the gun must not hit.)
  if (facing !== undefined) { const f = facing / (2 * Math.PI); layer.ground.arc(at, radius * WAX.grow * 1.1, f - 0.125, f + 0.125, { rgb: shade(rgb, 0.45), alpha, width: WAX.px * 1.25, keep: true, whole: true }); }
  if (!hit) return;
  const arm = radius * WAX.grow * 0.7, c = Math.cos(turn * 3), s = Math.sin(turn * 3);
  const stroke = (dx: number, dy: number, px: number) => layer.ground.segment({ x: at.x - dx * arm, y: at.y - dy * arm }, { x: at.x + dx * arm, y: at.y + dy * arm }, { rgb: wax, alpha, width: px, casing: 0.6, under: 0.18, keep: true, whole: true });
  stroke(0.72 * c - 0.69 * s, 0.69 * c + 0.72 * s, hit === 'side' ? WAX.px * 1.1 : WAX.px * 0.8);
  if (hit === 'side') stroke(0.72 * c + 0.69 * s, -0.69 * c + 0.72 * s, WAX.px * 1.1);
}

/** A red acetate sticker on the ground at `at` (m), `radius` m; its print and glint; a ring round it where the call
 * would hit (`hit`). */
export function stickerTarget(layer: MarkLayer, at: Pt, radius: number, alpha: number, hit: HitSide | null | undefined, facing?: number): void {
  const ink = { keep: true, whole: true };
  if (hit) layer.ground.arc(at, radius * 1.16, 0, 1, { rgb: hit === 'side' ? '250,250,245' : '150,150,150', alpha: alpha * 0.95, width: 3.2, casing: 0.8, under: 0.35, ...ink });
  layer.ground.disc(at, radius, { rgb: STICKER.red, alpha: alpha * STICKER.fill, ...ink });
  layer.ground.arc(at, radius * 0.97, 0, 1, { rgb: STICKER.edge, alpha: alpha * 0.8, width: 1.6, ...ink });
  // The print: a ring and a cross-hair.
  layer.ground.arc(at, radius * 0.5, 0, 1, { rgb: STICKER.print, alpha: alpha * 0.75, width: 1.3, ...ink });
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) layer.ground.segment({ x: at.x - dx * radius * 0.78, y: at.y - dy * radius * 0.78 }, { x: at.x + dx * radius * 0.78, y: at.y + dy * radius * 0.78 }, { rgb: STICKER.print, alpha: alpha * 0.75, width: 1.2, ...ink });
  // (Where its hit has a side: the front quarter printed dark, the armour.)
  if (facing !== undefined) { const f = facing / (2 * Math.PI); layer.ground.arc(at, radius * 0.86, f - 0.125, f + 0.125, { rgb: '60,6,4', alpha: alpha * 0.85, width: 3.2, ...ink }); }
  // The glint: the light along its upper edge (the sheet's gloss).
  layer.ground.arc(at, radius * 0.84, 0.82, 0.98, { rgb: STICKER.glint, alpha: alpha * 0.7, width: 1.8, ...ink });
  layer.ground.arc(at, radius * 0.84, 0.02, 0.06, { rgb: STICKER.glint, alpha: alpha * 0.45, width: 1.4, ...ink });
}
