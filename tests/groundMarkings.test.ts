/**
 * The ground units' decal markings (a video game asset tool; assets/vehicles/tools/markings.py, 3D Models): a marking
 * lands where it is asked, on the face it is asked for, and nowhere else. The module is pure numpy; its self-test lays
 * a tactical number and a ringed star on flat grids facing each way and reports what landed where.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';

const python = (() => {
  for (const exe of ['python', 'python3']) {
    try { execFileSync(exe, ['-c', 'import numpy'], { stdio: 'ignore' }); return exe; } catch { /* try the next */ }
  }
  return null;
})();

describe('the ground units\' markings', () => {
  it.skipIf(!python)('lay a number and a star where they are asked, the right way round on every face, and nothing on the wrong one', () => {
    const out = JSON.parse(execFileSync(python!, ['-I', 'assets/vehicles/tools/markings.py', '--selftest'], { encoding: 'utf8', timeout: 60000 }));
    for (const face of ['left', 'right', 'front', 'rear', 'top']) {
      const { text, star, rhombus, white, L } = out[face];
      // read the right way round: an "L"'s foot runs to the viewer's right, seen from outside, on every face
      expect(L.footRight).toBe(true);
      // "214", 0.4 m tall, centred on a = 0.3, its baseline at b = 2.0: 0.96 m wide, plus its stroke
      expect(text.a[0]).toBeCloseTo(-0.18, 1); expect(text.a[1]).toBeCloseTo(0.78, 1);
      expect(text.b[0]).toBeCloseTo(2.0, 1); expect(text.b[1]).toBeCloseTo(2.4, 1);
      // the star (r 0.3, its ring at 1.25 r) centred on (-1.0, 1.0)
      expect((star.a[0] + star.a[1]) / 2).toBeCloseTo(-1.0, 1); expect((star.b[0] + star.b[1]) / 2).toBeCloseTo(1.0, 1);
      expect(star.a[1] - star.a[0]).toBeCloseTo(0.77, 1);
      expect(rhombus.count).toBe(0);                     // asked for another face: none lands on this one
      expect(white).toBe(true);                          // the marked texels, and only they, turned white
    }
  });
});
