/**
 * What the marks thrown on the ground as the projector's light share (in the strike video game; the owner's decision of
 * 2026-12-10: every mark on the terrain is light thrown through an acetate sheet, src/render/marks/projector.ts): a
 * stroke's ink as that light, and a place on the ground as a mark sized on the screen needs it, so a ring that was a
 * fixed size over the picture lies on the ground at that size where it is.
 *
 * @module
 */
import type { Ink, MarkLayer, Pt } from '../render/marks/markLayer';
import { isOnGround } from '../render/marks/markLayout';
import { FILM_INKS, MAP_MPP, THROWN_WIDTH } from '../render/marks/projector';

/** What a mark laid on the ground needs of the view: a ground point on the screen, the ground's height, the metres a
 * px covers. */
interface GroundView {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
}

/** A stroke of the projector's light in `rgb` at strength `alpha`, its core `width` px (the front's outlines' when not
 * given), kept through the pause's drain (Ink.thrown). */
export const thrown = (rgb: string, alpha = 1, width: number = THROWN_WIDTH): Ink => ({ rgb, alpha, width, thrown: true, keep: true });

/** The least a mark on the ground is squashed by the camera's tilt for its size's sake: tilted further, it is laid
 * larger by the square root of the squash, so a ring keeps both a width and a height to read by. */
const SQUASH_LEAST = 0.2;

/** A solid dot of the projector's light, `r` px, as an arc's ink: its line as wide as the dot, round half its radius
 * (`dot(...)` laid by `layer.ground.arc(at, (r / 2) * mpp, 0, 1, ink)`): a core and a glow, as the lines have. */
export const dotInk = (rgb: string, alpha: number, r: number): Ink => thrown(rgb, alpha, r);

/** A place on the ground for a mark sized in px: the point, the metres a px of the mark covers there (a px across the
 * screen, made larger where the camera's tilt squashes the ground), the ground's ways (unit) for the screen's right
 * and down, and the turn (from north, clockwise) of the screen's right. */
export interface Spot { at: Pt; mpp: number; right: Pt; down: Pt; turn: number }

/** The spot at ground point `at` for a mark reaching `reachPx` px round it; null where any of it lies past the layer's
 * ground (the caller lays the mark on the screen there instead). */
export function spotOf(layer: MarkLayer, v: GroundView, at: Pt, reachPx: number): Spot | null {
  const z = v.heightAt(at.x, at.y), flat = v.metresPerPx({ ...at, z });
  if (!isOnGround(layer.gpu.box, at, (reachPx * flat) / Math.sqrt(SQUASH_LEAST))) return null;
  // (The ground's move for a move on the screen: the screen's px a metre east and a metre north, turned round.)
  const o = v.project({ ...at, z }), e = v.project({ x: at.x + 10, y: at.y, z }), n = v.project({ x: at.x, y: at.y + 10, z });
  const ex = e.x - o.x, ey = e.y - o.y, nx = n.x - o.x, ny = n.y - o.y, det = ex * ny - ey * nx;
  if (!o.isVisible || !e.isVisible || !n.isVisible || Math.abs(det) < 1e-9) return { at, mpp: flat, right: { x: 1, y: 0 }, down: { x: 0, y: -1 }, turn: 0.25 };
  const unit = (x: number, y: number): Pt => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
  const right = unit(ny / det, -ey / det), down = unit(-nx / det, ex / det);
  // (The squash: the screen's px a metre toward the camera covers over a metre across covers.)
  const px = (d: Pt) => Math.hypot(ex * d.x + nx * d.y, ey * d.x + ny * d.y), squash = Math.min(1, Math.max(SQUASH_LEAST, px(down) / (px(right) || 1)));
  return { at, mpp: flat / Math.sqrt(squash), right, down, turn: Math.atan2(right.x, right.y) / (2 * Math.PI) };
}

/** The ground point `x` px to the screen's right of spot `s` and `y` px down from it (at the spot's own scale). */
export const put = (s: Spot, x: number, y: number): Pt => ({ x: s.at.x + (s.right.x * x + s.down.x * y) * s.mpp, y: s.at.y + (s.right.y * x + s.down.y * y) * s.mpp });

/** The metres a px of a mark in ink `rgb` covers where the view's own is `mpp`: a mark on film (the black aim) is held
 * to the map, laid at MAP_MPP (its size as at play distance, so it scales with the map at every zoom, a real mark on
 * the acetate: the owner, 2026-12-12); any other at the view's, held to the screen. */
export const mppFor = (rgb: string, mpp: number): number => (FILM_INKS.has(rgb) ? MAP_MPP : mpp);

/** Spot `s` for a mark in ink `rgb`: on film, laid at the map's scale (mppFor); any other as it is. */
export const spotFor = (s: Spot, rgb: string): Spot => (FILM_INKS.has(rgb) ? { ...s, mpp: MAP_MPP } : s);
