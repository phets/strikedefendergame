/**
 * The overview's camera (a video game's map room, src/ui/table/tableShots.ts fitOverview): at its look down (60 deg),
 * on a wide and a narrow screen, every framed point (the shelf, the chapter card, the relief, a sign) inside the
 * frame; the nearest fit (the shelf's front on the frame's foot or across its whole width) dollied back along the view.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { TABLE } from '../src/ui/table/tableScene';
import { matWidth, SHELF, shelfRow } from '../src/ui/table/tableShelf';
import { CHAPTER_CARD } from '../src/ui/table/chapterCard';
import { OVERVIEW, overview } from '../src/ui/table/tableShots';

/** A table's frame: a relief 1.6 m deep, a sign standing near its back corner. */
const frame = { d: 1.6, top: 0.05, signs: [new THREE.Vector3(1.1, TABLE.top + 0.35, -1.1)] };
/** The frame's place of `p` (-1 to 1 each way) from the camera of shot `s` at `aspect`. */
function onScreen(s: ReturnType<typeof overview>, aspect: number, p: THREE.Vector3): THREE.Vector3 {
  const c = new THREE.PerspectiveCamera(s.fov, aspect, 0.01, 50);
  c.position.copy(s.pos); c.lookAt(s.look); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return p.clone().project(c);
}

describe('the overview', () => {
  it('looks down 60 deg, as the owner picked', () => expect(OVERVIEW.pitch).toBe(60));
  it('stands a little back from the nearest fit (the owner, 2026-12-09)', () => expect(OVERVIEW.dolly).toBeCloseTo(1.12, 12));
  for (const aspect of [16 / 9, 1366 / 768, 4 / 3, 1]) {
    it(`frames the shelf and the map on ${aspect.toFixed(2)}`, () => {
      const s = overview(aspect, 0, frame), dir = s.look.clone().sub(s.pos).normalize();
      expect(THREE.MathUtils.radToDeg(Math.asin(-dir.y))).toBeCloseTo(OVERVIEW.pitch, 6);
      expect(s.fov).toBe(OVERVIEW.fov);
      const front = SHELF.z + 0.26, y = TABLE.top + 0.024, felt = [-1.39, 1.39].map(x => onScreen(s, aspect, new THREE.Vector3(x, y, front)));
      const far = TABLE.reliefZ - frame.d / 2 - 0.04, map = [-1.39, 1.39].map(x => onScreen(s, aspect, new THREE.Vector3(x, TABLE.top + 0.03, far)));
      for (const q of [...felt, ...map, onScreen(s, aspect, frame.signs[0]!)]) {
        expect(Math.abs(q.x)).toBeLessThanOrEqual(1 + 1e-9);
        expect(Math.abs(q.y)).toBeLessThanOrEqual(1 + 1e-9);
      }
      // (Dollied back from the nearest fit, the shelf's front on the frame's foot or its width the frame's: so the
      // shelf now clear of the foot and of the sides by a margin of table.)
      const foot = Math.min(...felt.map(q => q.y)), wide = felt[1]!.x - felt[0]!.x;
      expect(foot).toBeGreaterThan(-1 + OVERVIEW.margin + 0.02);
      expect(wide).toBeLessThan(2 * (1 - OVERVIEW.margin) - 0.02);
      // (A dolly: back along the view, the field of view kept; the nearest fit, from the shelf's front on the foot or
      // its width across, at 1 / OVERVIEW.dolly of the distance.)
      const near = s.look.clone().lerp(s.pos, 1 / OVERVIEW.dolly);
      const nf = [-1.39, 1.39].map(x => onScreen({ ...s, pos: near }, aspect, new THREE.Vector3(x, y, front)));
      const nFoot = Math.min(...nf.map(q => q.y)), nWide = nf[1]!.x - nf[0]!.x;
      expect(Math.abs(nFoot + 1 - OVERVIEW.margin) < 1e-6 || nWide > 2 * (1 - OVERVIEW.margin) - 1e-6).toBe(true);
    });
  }
});

describe('the shelf\'s row on the mat', () => {
  const mat = matWidth(TABLE.relief), row = shelfRow(mat, 9), card = { x0: row.cardX - CHAPTER_CARD.wM / 2, x1: row.cardX + CHAPTER_CARD.wM / 2 };
  it('lays the mat flush with the map\'s plinth, on its centre line', () => {
    expect(mat).toBeCloseTo(TABLE.relief + 0.08, 12);
  });
  it('holds the card and nine stands at today\'s sizes, evenly spaced, inside the mat', () => {
    expect(row.fits).toBe(true);
    expect(row.tagW).toBeCloseTo(0.207, 3);
    const edges = [[card.x0, card.x1], ...row.standX.map(x => [x - row.tagW / 2, x + row.tagW / 2])] as [number, number][];
    const spaces = [edges[0]![0] + mat / 2, ...edges.slice(1).map((e, k) => e[0] - edges[k]![1]), mat / 2 - edges.at(-1)![1]];
    for (const s of spaces) expect(s).toBeCloseTo(spaces[0]!, 9);
    expect(spaces[0]).toBeGreaterThan(0);
  });
  it('says so when a mat is too narrow for them', () => {
    expect(shelfRow(1.5, 9).fits).toBe(false);
  });
});
