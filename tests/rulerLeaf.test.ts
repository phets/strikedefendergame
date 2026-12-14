/**
 * The ruler's purchase leaf (a video game; src/ui/shelf/ruler.ts): shut, it lies under the ruler; it slides out from
 * under toward the battle without rising (never through the ruler), and only once clear of it rises level with the
 * ruler, its near edge at the hinge.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { leafPose, RULER, RULER_D } from '../src/ui/shelf/ruler';
import { BED } from '../src/ui/shelf/foamBed';

describe('the purchase leaf', () => {
  const low = BED.top - RULER.t - RULER.gap;
  it('lies shut under the ruler', () => {
    expect(leafPose(0)).toEqual({ z: RULER.near, y: low });
  });
  it('slides out flat while any of it is still under the ruler', () => {
    for (let e = 0; e <= 1.0001; e += 0.01) {
      const p = leafPose(e), farEdgeOfLeafUnderRuler = p.z > RULER.far;
      if (farEdgeOfLeafUnderRuler) expect(p.y).toBeCloseTo(low);
    }
  });
  it('opens level with the ruler beyond its far edge, a hinge gap from it', () => {
    const p = leafPose(1);
    expect(p.y).toBeCloseTo(BED.top);
    expect(p.z).toBeCloseTo(RULER.far - RULER.sep);
    expect(p.z - RULER_D).toBeLessThan(RULER.far);
  });
});
