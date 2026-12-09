/**
 * The video game's tests: an arriving column's cue by its kind (src/ui/columnCues.ts): each pincer arrow ends at its
 * own stretch, a counter-attack's at its aim.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { type ColumnCue, cuePathsOf } from '../src/ui/columnCues';

/** Five stretches' enemy lines 400 m apart along x at y 200, our line at y 0; columns coming from the north. */
const ahead = (k: number) => ({ x: -800 + k * 400, y: 200 });
const SOUTH = Math.PI;

describe('a column’s cue by its kind', () => {
  it('each pincer arrow ends at its own stretch, even where their roads cross', () => {
    const cues: ColumnCue[] = [
      { kind: 'pincer', from: { x: -400, y: 1400 }, heading: SOUTH, to: ahead(3), stretch: 3, move: 'p' },
      { kind: 'pincer', from: { x: 400, y: 1400 }, heading: SOUTH, to: ahead(1), stretch: 1, move: 'p' },
      { kind: 'pincer', from: { x: 0, y: 1600 }, heading: SOUTH, to: ahead(2), stretch: 2, move: 'p' },
    ];
    for (const path of cuePathsOf(cues)) expect(path.pts[path.pts.length - 1]).toEqual(ahead(path.cue.stretch));
  });

  it('a counter-attack’s arrow ends at its aim, the base of our bulge', () => {
    const aim = { x: 150, y: -120 }, cut = [{ x: -150, y: -120 }, aim] as const;
    const [path] = cuePathsOf([{ kind: 'counter', from: { x: 900, y: 1200 }, heading: SOUTH, to: aim, stretch: 2, cut }]);
    expect(path!.pts[path!.pts.length - 1]).toEqual(aim);
  });
});
