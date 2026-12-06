/**
 * The video game's tests: the overlay cards laid over boxes on the screen (src/ui/overlayPlace.ts).
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARD_BOTTOM_LEFT, CARD_MIDDLE, CARD_MIDDLE_TOP, cardPoseOf, metresPerPxOf, placeCardOnScreen } from '../src/ui/overlayPlace';
import { cardPose, WATCH_PLACE } from '../src/ui/stopwatchPlace';

// A video game's HUD: the stopwatch, the shelf, the hit vignette and the wave sign each had their own copy of the
// "card over a screen box" sum. The shared one must give every one of them the very same numbers (to the last bit), so
// no card moves a pixel. Each old expression is copied here as it was and checked against the shared code.

/** A seeded stream of numbers in 0..1 (the same cases every run). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const cases = (() => {
  const r = seeded(7), list = [];
  for (let n = 0; n < 400; n++) {
    const W = Math.round(320 + r() * 3500), H = Math.round(240 + r() * 2000);
    list.push({
      W, H, fov: 5 + r() * 80, aspect: 0.5 + r() * 3, depth: [1, 0.5, 2.5][n % 3]!,
      left: r() * W, top: r() * H, w: 1 + r() * 600, h: 1 + r() * 400, lift: r() * 500,
    });
  }
  list.push({ W: 0, H: 0, fov: 30, aspect: 1.7, depth: 1, left: 0, top: 0, w: 0, h: 0, lift: 0 });
  return list;
})();

/** A stand-in card: records its position and scale. */
function fakeCard() {
  const v = () => ({ x: NaN, y: NaN, z: NaN, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } });
  return { position: v(), scale: v() };
}

describe('placeCardOnScreen against the old copies', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('lays the hit vignette (middle anchor) as hitVignette.ts did', () => {
    for (const c of cases) {
      vi.stubGlobal('innerWidth', c.W); vi.stubGlobal('innerHeight', c.H);
      const camera = { fov: c.fov, aspect: c.aspect }, x = c.left, y = c.top, w = c.w, h = c.h, depth = c.depth;
      // (hitVignette.ts before: VIGNETTE.depth as `depth`.)
      const viewH = 2 * depth * Math.tan((camera.fov * Math.PI) / 360), ky = viewH / Math.max(1, innerHeight), kx = (viewH * camera.aspect) / Math.max(1, innerWidth);
      const card = fakeCard();
      placeCardOnScreen(card as never, camera, { left: x, top: y, w, h }, depth, CARD_MIDDLE);
      expect(card.position).toMatchObject({ x: (x + w / 2 - innerWidth / 2) * kx, y: (innerHeight / 2 - y - h / 2) * ky, z: -depth });
      expect(card.scale).toMatchObject({ x: w * kx, y: h * ky, z: 1 });
    }
  });

  it('lays the shelf and store cards (bottom-left anchor) as shelf.ts put did', () => {
    for (const c of cases) {
      vi.stubGlobal('innerWidth', c.W); vi.stubGlobal('innerHeight', c.H);
      const camera = { fov: c.fov, aspect: c.aspect }, left = c.left, top = c.top, w = c.w, h = c.h, depth = c.depth;
      // (shelf.ts put before: SHELF_PLACE.depth as `depth`.)
      const viewH = 2 * depth * Math.tan((camera.fov * Math.PI) / 360), ky = viewH / Math.max(1, innerHeight), kx = (viewH * camera.aspect) / Math.max(1, innerWidth);
      const card = fakeCard();
      placeCardOnScreen(card as never, camera, { left, top, w, h }, depth, CARD_BOTTOM_LEFT);
      expect(card.position).toMatchObject({ x: (left - innerWidth / 2) * kx, y: (innerHeight / 2 - top - h) * ky, z: -depth });
      expect(card.scale).toMatchObject({ x: w * kx, y: h * ky, z: 1 });
    }
  });
});

describe('the watch and the wave sign against the old copies', () => {
  it('poses the watch (middle-top anchor, lifted) as stopwatchPlace.ts cardPose did', () => {
    for (const c of cases) {
      const camera = { fov: c.fov, aspect: c.aspect }, view = { w: c.W, h: c.H }, lift = c.lift;
      const box = { left: c.left, top: c.top, right: c.left + c.w, bottom: c.top + c.h };
      // (stopwatchPlace.ts cardPose before.)
      const viewH = 2 * WATCH_PLACE.depth * Math.tan((camera.fov * Math.PI) / 360), ky = viewH / Math.max(1, view.h), kx = (viewH * camera.aspect) / Math.max(1, view.w);
      const w = box.right - box.left, h = box.bottom - box.top;
      const was = { x: (box.left + w / 2 - view.w / 2) * kx, y: (view.h / 2 - box.top + lift) * ky, w: w * kx, h: h * ky };
      expect(cardPose(box, lift, camera, view)).toEqual(was);
      expect(cardPoseOf({ left: box.left, top: box.top, w, h }, CARD_MIDDLE_TOP, camera, WATCH_PLACE.depth, view, lift)).toEqual(was);
    }
  });

  it('gives the wave sign’s edge plate the scale waveSign.ts did', () => {
    for (const c of cases) {
      const cam = { fov: c.fov, aspect: c.aspect }, vh = c.H, depth = 1;
      // (waveSign.ts edgeOf before.)
      const viewH = 2 * depth * Math.tan((cam.fov * Math.PI) / 360), k = viewH / Math.max(1, vh);
      expect(metresPerPxOf(cam, depth, { w: c.W, h: vh }).ky).toBe(k);
    }
  });

  it('writes into the given objects and allocates none of its own for a placed card', () => {
    const out = { kx: 0, ky: 0 }, pose = { x: 0, y: 0, w: 0, h: 0 };
    expect(metresPerPxOf({ fov: 30, aspect: 2 }, 1, { w: 1920, h: 1080 }, out)).toBe(out);
    expect(cardPoseOf({ left: 1, top: 2, w: 3, h: 4 }, CARD_MIDDLE, { fov: 30, aspect: 2 }, 1, { w: 1920, h: 1080 }, 0, pose)).toBe(pose);
  });
});
