/**
 * A card over a box on the screen: how the video game's overlay pictures (the stopwatch, the unit shelf and its store,
 * the hit vignette, the wave sign's edge plate) are laid in front of an overlay camera so they land on the CSS pixels
 * their presses cover.
 *
 * The overlay camera sits at its scene's origin looking down −Z. At a depth `d` its view is `2 d tan(fov / 2)` metres
 * high; across and down each take their own share of the view (the camera's own aspect, not the window's), so a card
 * lands on its box even when the camera's aspect lags the window's (a resize while the battle was built behind the
 * sand table).
 *
 * @module
 */
import type * as THREE from 'three/webgpu';

/** A box on the screen: its left and top edges, width and height, CSS px. */
export interface ScreenRect { left: number; top: number; w: number; h: number }
/** Where a card's origin sits in it: a share of its width from the left (`x`) and of its height from the top (`y`). */
interface CardAnchor { readonly x: number; readonly y: number }
/** A card's pose in the overlay camera's frame: its origin's x and y at the card's depth, its width and height (m). */
interface CardPose { x: number; y: number; w: number; h: number }
/** The view the boxes are measured in, CSS px. */
interface ScreenView { w: number; h: number }
/** The overlay camera, as far as the placing reads it. */
interface OverlayLens { fov: number; aspect: number }

/** A card whose origin is its middle (a plane geometry as made). */
export const CARD_MIDDLE: CardAnchor = { x: 0.5, y: 0.5 };
/** A card whose origin is its bottom-left corner. */
export const CARD_BOTTOM_LEFT: CardAnchor = { x: 0, y: 1 };
/** A card whose origin is the middle of its top edge (the watch, hung from its bow). */
export const CARD_MIDDLE_TOP: CardAnchor = { x: 0.5, y: 0 };

/** Metres a CSS pixel at `depth` (m) in front of `camera` on a view `view`: across (`kx`) and down (`ky`), into
 * `out`. */
export function metresPerPxOf(camera: OverlayLens, depth: number, view: ScreenView, out = { kx: 0, ky: 0 }): { kx: number; ky: number } {
  const viewH = 2 * depth * Math.tan((camera.fov * Math.PI) / 360);
  out.ky = viewH / Math.max(1, view.h); out.kx = (viewH * camera.aspect) / Math.max(1, view.w);
  return out;
}

/** The card's metres a pixel across and down (kx, ky: m per px), filled for each pose. */
const k = { kx: 0, ky: 0 };

/** The pose of a card over `rect` raised by `lift` CSS px, its origin at `anchor`, `depth` m in front of `camera` on a
 * view `view`, into `out`. */
export function cardPoseOf(rect: ScreenRect, anchor: CardAnchor, camera: OverlayLens, depth: number, view: ScreenView, lift = 0, out: CardPose = { x: 0, y: 0, w: 0, h: 0 }): CardPose {
  metresPerPxOf(camera, depth, view, k);
  out.x = (rect.left + anchor.x * rect.w - view.w / 2) * k.kx;
  out.y = (view.h / 2 - rect.top - anchor.y * rect.h + lift) * k.ky;
  out.w = rect.w * k.kx; out.h = rect.h * k.ky;
  return out;
}

const pose: CardPose = { x: 0, y: 0, w: 0, h: 0 }, page: ScreenView = { w: 0, h: 0 };

/** Card `card` laid over `rect` (CSS px of the page's window), its origin at `anchor`, `depth` m in front of `camera`:
 * placed and sized (its scale is its size, m: a unit card). Allocates nothing. */
export function placeCardOnScreen(card: THREE.Object3D, camera: OverlayLens, rect: ScreenRect, depth: number, anchor: CardAnchor): void {
  page.w = innerWidth; page.h = innerHeight;
  cardPoseOf(rect, anchor, camera, depth, page, 0, pose);
  card.position.set(pose.x, pose.y, -depth);
  card.scale.set(pose.w, pose.h, 1);
}
