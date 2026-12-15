/**
 * The battle stopwatch's pure parts (a video game's HUD; src/ui/stopwatch.ts split into its parts): where it stands,
 * its keys and presses, and the outline mask's numbers. Each is checked against the expression the one-file stopwatch
 * used, so the split moves nothing on screen.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { toggledSpeed, type Clock } from '../src/rules/clock';
import { coverageOf, maskOf } from '../src/ui/outlineMask';
import { actOn, watchKeyOf } from '../src/ui/stopwatchInput';
import { HIDDEN_PUSHER, PARTS } from '../src/ui/stopwatchModel';
import { indexWithoutSleeve } from '../src/ui/watchSleeve';
import { cardPose, leavingNext, liftOf, WATCH_PLACE, watchBox } from '../src/ui/stopwatchPlace';

const VIEWS = [{ w: 1280, h: 720 }, { w: 1366, h: 768 }, { w: 1920, h: 1080 }, { w: 2560, h: 1080 }, { w: 800, h: 1200 }];

describe('where the stopwatch stands', () => {
  it('its box and picture size are the old placing\'s', () => {
    for (const view of VIEWS) for (const aspect of [0.76, 1]) for (const dpr of [1, 1.25, 2]) {
      const hPx = Math.round(WATCH_PLACE.share * view.h), wPx = Math.round(hPx * aspect);
      const left = Math.round(WATCH_PLACE.margin * view.h), bottom = view.h - Math.round(WATCH_PLACE.bottom * view.h);
      expect(watchBox(view, aspect, dpr)).toEqual({ box: { left, top: bottom - hPx, right: left + wPx, bottom }, picture: { w: Math.max(1, Math.round(wPx * dpr)), h: Math.max(1, Math.round(hPx * dpr)) } });
    }
  });

  it('its card is the old card\'s, lifted or not, whatever the camera\'s aspect', () => {
    for (const view of VIEWS) for (const camera of [{ fov: 40, aspect: view.w / view.h }, { fov: 55, aspect: 1.2 }]) for (const lift of [0, 37.5]) {
      const box = watchBox(view, 0.76, 1).box;
      const viewH = 2 * WATCH_PLACE.depth * Math.tan((camera.fov * Math.PI) / 360), ky = viewH / Math.max(1, view.h), kx = (viewH * camera.aspect) / Math.max(1, view.w);
      const w = box.right - box.left, h = box.bottom - box.top;
      expect(cardPose(box, lift, camera, view)).toEqual({ x: (box.left + w / 2 - view.w / 2) * kx, y: (view.h / 2 - box.top + lift) * ky, w: w * kx, h: h * ky });
    }
  });

  it('leaves at 0.04 a frame, lands at 0.05, held in 0 to 1', () => {
    expect(leavingNext(0, true)).toBe(0.04);
    expect(leavingNext(1, false)).toBe(0.95);
    expect(leavingNext(0.99, true)).toBe(1);
    expect(leavingNext(0.01, false)).toBe(0);
    let l = 1, frames = 0;
    while (l > 0) { l = leavingNext(l, false); frames++; }
    expect(frames).toBe(20);
  });

  it('drops out of the bottom edge by the square of its share', () => {
    for (const leaving of [0, 0.25, 0.5, 1]) expect(liftOf(leaving, 768)).toBe(-leaving * leaving * 768 * 0.4);
  });
});

describe('the stopwatch\'s keys and presses', () => {
  it('P and Space work the crown (their default stopped), [ and ] the pusher at two, Escape only sinks the one at ten', () => {
    expect(watchKeyOf('KeyP')).toEqual({ part: 'crown', does: 'act', isTaken: true });
    expect(watchKeyOf('Space')).toEqual({ part: 'crown', does: 'act', isTaken: true });
    expect(watchKeyOf('BracketLeft')).toEqual({ part: 'faster', does: 'slower' });
    expect(watchKeyOf('BracketRight')).toEqual({ part: 'faster', does: 'faster' });
    expect(watchKeyOf('Escape')).toEqual({ part: 'menu', does: 'sink' });
    for (const code of ['KeyA', 'Digit1', 'Enter', 'KeyR']) expect(watchKeyOf(code)).toBeNull();
  });

  it('the crown pauses and resumes, the pushers set the speed, the one at ten opens the panel', () => {
    const clock: Clock = { time: 0, owed: 0, isPaused: false, speed: 1 }, menu = vi.fn();
    actOn(clock, 'crown', menu);
    expect(clock.isPaused).toBe(true);
    actOn(clock, 'crown', menu);
    expect(clock.isPaused).toBe(false);
    actOn(clock, 'faster', menu);
    expect(clock.speed).toBe(toggledSpeed(1));
    actOn(clock, 'faster', menu);
    expect(clock.speed).toBe(1);
    expect(menu).not.toHaveBeenCalled();
    actOn(clock, 'menu', menu);
    expect(menu).toHaveBeenCalledOnce();
  });

  it('presses only parts it shows: the crown and the pushers at two and ten, the model\'s pusher at four hidden (no dead control)', () => {
    expect(Object.keys(PARTS).sort()).toEqual(['crown', 'faster', 'menu']);
    expect(Object.values(PARTS)).not.toContain(HIDDEN_PUSHER);
  });

  it('takes the hidden pusher sleeve out of the case: its own triangles only, never the band it stands on', () => {
    const at = { x: 0.0226, y: -0.013 };
    // A band triangle near the sleeve with its mirror across x = 0 (vertices 0-2 and 3-5); a sleeve triangle (6-8),
    // no mirror; a triangle joining the band and the sleeve (0, 6, 7) is kept.
    const band = [[0.0255, -0.0147, 0], [0.0255, -0.0147, 0.001], [0.025, -0.016, 0]];
    const sleeve = [[0.026, -0.015, -0.0029], [0.026, -0.015, 0.0009], [0.0262, -0.0148, 0.0009]];
    const positions = new THREE.BufferAttribute(new Float32Array([...band, ...band.map(([x, y, z]) => [-x!, y!, z!]), ...sleeve].flat()), 3);
    expect(indexWithoutSleeve(positions, [0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 6, 7], at)).toEqual([0, 1, 2, 3, 4, 5, 0, 6, 7]);
  });
});

describe('the outline mask', () => {
  /** A picture `w` × `h` of half floats, each texel's alpha `alphaOf(x, y)`, its rows `stride` half floats apart. */
  const picture = (w: number, h: number, stride: number, alphaOf: (x: number, y: number) => number) => {
    const px = new Uint16Array(stride * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * stride + x * 4 + 3] = THREE.DataUtils.toHalfFloat(alphaOf(x, y));
    return px;
  };
  const alphaOf = (x: number, y: number) => ((x + y) % 3) / 2;

  it('reads the coverage from packed rows and from rows padded to 256 bytes alike', () => {
    for (const [w, h] of [[64, 3], [5, 4], [33, 2]] as const) {
      const packed = coverageOf(picture(w, h, w * 4, alphaOf), w, h), padded = coverageOf(picture(w, h, (Math.ceil((w * 8) / 256) * 256) / 2, alphaOf), w, h);
      expect(padded).toEqual(packed);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        expect(packed[(y * w + x) * 4 + 3]).toBe(Math.round(Math.min(1, alphaOf(x, y)) * 255));
        expect(packed[(y * w + x) * 4]).toBe(0);
      }
    }
  });

  it('places the outline at the watch\'s box in each layer\'s own frame, over the whole view', () => {
    const m = maskOf('data:x', { left: 1000, top: 20, right: 1187, bottom: 265 }, 30, { left: 10, top: 5 }, { w: 1280, h: 720 });
    expect(m).toEqual({
      maskImage: 'url(data:x), linear-gradient(#000 0 0)',
      maskPosition: '990px -15px, -10px -5px',
      maskSize: '187px 245px, 1280px 720px',
      maskRepeat: 'no-repeat', maskComposite: 'exclude', maskClip: 'no-clip',
    });
  });
});
