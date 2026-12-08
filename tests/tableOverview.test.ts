/**
 * The overview's camera tries (a video game's map room, src/ui/table/tableShots.ts fitOverview): at each look down,
 * on a wide and a narrow screen, every framed point (the shelf, the chapter card, the relief, a sign) inside the
 * frame, the shelf's front on the frame's foot or across its whole width.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { TABLE } from '../src/ui/table/tableScene';
import { SHELF } from '../src/ui/table/tableShelf';
import { OVERVIEW, overview, setOverviewPitch } from '../src/ui/table/tableShots';

/** A table's frame: a relief 1.6 m deep, a sign standing near its back corner. */
const frame = { d: 1.6, top: 0.05, signs: [new THREE.Vector3(1.1, TABLE.top + 0.35, -1.1)] };
/** The frame's place of `p` (-1 to 1 each way) from the camera of shot `s` at `aspect`. */
function onScreen(s: ReturnType<typeof overview>, aspect: number, p: THREE.Vector3): THREE.Vector3 {
  const c = new THREE.PerspectiveCamera(s.fov, aspect, 0.01, 50);
  c.position.copy(s.pos); c.lookAt(s.look); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return p.clone().project(c);
}

afterEach(() => setOverviewPitch(null));

describe('the overview tries', () => {
  for (const pitch of [30, 45, 60]) for (const aspect of [16 / 9, 4 / 3]) {
    it(`frames the shelf and the map at ${pitch} deg on ${aspect.toFixed(2)}`, () => {
      setOverviewPitch(pitch);
      const s = overview(aspect, 0, frame), dir = s.look.clone().sub(s.pos).normalize();
      expect(THREE.MathUtils.radToDeg(Math.asin(-dir.y))).toBeCloseTo(pitch, 6);
      expect(s.fov).toBe(OVERVIEW.fov);
      const front = SHELF.z + 0.26, y = TABLE.top + 0.024, felt = [-1.57, 1.08].map(x => onScreen(s, aspect, new THREE.Vector3(x, y, front)));
      const far = TABLE.reliefZ - frame.d / 2 - 0.04, map = [-1.39, 1.39].map(x => onScreen(s, aspect, new THREE.Vector3(x, TABLE.top + 0.03, far)));
      for (const q of [...felt, ...map, onScreen(s, aspect, frame.signs[0]!)]) {
        expect(Math.abs(q.x)).toBeLessThanOrEqual(1 + 1e-9);
        expect(Math.abs(q.y)).toBeLessThanOrEqual(1 + 1e-9);
      }
      // (The shelf's front on the frame's foot, or its width the frame's.)
      const foot = Math.min(...felt.map(q => q.y)), wide = felt[1]!.x - felt[0]!.x;
      expect(Math.abs(foot + 1 - OVERVIEW.margin) < 1e-6 || wide > 2 * (1 - OVERVIEW.margin) - 1e-6).toBe(true);
    });
  }
});
