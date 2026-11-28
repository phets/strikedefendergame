/**
 * The quality ladder across battles on one view (a video game; src/render/look/quality.ts): a battle started again on
 * a view that drew one before settles afresh, so its first heavy frame does not step the rung down (the first "again"
 * of the one-page game stepped from rung 0 to rung 4 and took 30 s).
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import { qualityLadder } from '../../src/render/look/quality';

const page = globalThis as { document?: unknown; addEventListener?: unknown };
afterEach(() => { delete page.document; delete page.addEventListener; });

/** A ladder on a page stubbed for it (its read-out and its keys), and the rungs it was put on. */
function ladder() {
  page.document = { createElement: () => ({ style: {} }), body: { appendChild: (e: unknown) => e } };
  page.addEventListener = () => {};
  const rungs: number[] = [];
  return { l: qualityLadder((_, __, k) => { rungs.push(k); }), rungs };
}

/** `n` frames of `ms` each. */
const frames = (l: ReturnType<typeof qualityLadder>, n: number, ms: number) => { for (let k = 0; k < n; k++) l.frame(ms); };

describe('the quality ladder', () => {
  it('steps a rung down for a far too slow frame once settled', () => {
    const { l } = ladder();
    frames(l, 300, 16);
    l.frame(1400);
    expect(l.state().rung).toBe(1);
  });
  it('keeps its rung through a battle start\'s heavy first frame after restart', () => {
    const { l } = ladder();
    frames(l, 300, 16);
    l.restart();
    l.frame(1400);
    frames(l, 300, 16);
    expect(l.state().rung).toBe(0);
  });
});
