/**
 * The video game's tests: the marks' type faces and their fallback characters (src/render/marks/faces.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { ATLAS_W, BASE, CELL, FACES, PAD, RADIUS, emptyAtlas, fillAtlas, layoutText, sdfOf, type Raster } from '../src/render/marks/faces';
import { printBoard, PRINT, PRINT_TEXELS } from '../src/render/marks/printOn';

// A video game's text drawn by the renderer (src/render/marks/faces.ts): the faces' coverage turned into distances, the
// atlas filled cell by cell, a string placed at its size and alignment; and a board printed on a surface (printOn.ts).

/** A disc `r` px round the cell's middle, as a canvas would cover it (coverage by distance, a px of edge). */
function disc(r: number): Float32Array {
  const a = new Float32Array(CELL * CELL), m = CELL / 2;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) a[y * CELL + x] = Math.min(1, Math.max(0, r - Math.hypot(x + 0.5 - m, y + 0.5 - m) + 0.5));
  return a;
}
/** Each character a filled box of its advance (half the size wide). */
const boxes: Raster = () => ({ alpha: disc(10), advance: 16 });

describe('the faces', () => {
  it('turns coverage into distances: 0.5 on the edge, falling a texel at a time outside, rising inside', () => {
    const sdf = sdfOf(disc(12), CELL, CELL, RADIUS), at = (x: number) => sdf[(CELL / 2) * CELL + x]! / 255;
    // (Along the middle row: the edge 12 px out from the middle, between texels 35 and 36; within half a texel, as a
    // coverage of whole texels allows.)
    expect(at(CELL / 2 + 11)).toBeGreaterThan(0.5);
    expect(at(CELL / 2 + 12)).toBeLessThan(0.5);
    expect(at(CELL / 2 + 12)).toBeGreaterThan(0.5 - 1 / (2 * RADIUS) - 0.01);
    expect(at(CELL / 2 + 15) - at(CELL / 2 + 16)).toBeCloseTo(1 / (2 * RADIUS), 2);
    expect(at(CELL / 2 + 8) - at(CELL / 2 + 9)).toBeCloseTo(1 / (2 * RADIUS), 2);
    expect(at(0)).toBe(0);
  });

  it('fills a cell for every face\'s every character, rows from the top, and is ready after', () => {
    const atlas = emptyAtlas();
    expect(atlas.ready).toBe(false);
    fillAtlas(atlas, boxes);
    const total = Object.values(FACES).reduce((n, f) => n + f.chars.length, 0);
    expect(atlas.cells.size).toBe(total);
    const second = atlas.cells.get('digits1')!;
    expect(second.u0).toBeCloseTo(CELL / ATLAS_W, 6);
    expect(second.v0).toBe(0);
    expect(second.advance).toBeCloseTo(0.5, 6);
    // (The first cell's middle is inside its disc.)
    expect((atlas.texture.image.data as Uint8Array)[(CELL / 2) * ATLAS_W + CELL / 2]!).toBeGreaterThan(200);
  });

  it('places a string by its advances, its right end at the point when right-aligned, capitals round the point', () => {
    const atlas = emptyAtlas();
    fillAtlas(atlas, boxes);
    const left = layoutText(atlas, '0:42', { face: 'digits', px: 32 }), right = layoutText(atlas, '0:42', { face: 'digits', px: 32, align: 'right' });
    expect(left).toHaveLength(4);
    expect(left[1]!.x0 - left[0]!.x0).toBeCloseTo(16, 6);
    expect(right[3]!.x0 - left[3]!.x0).toBeCloseTo(-64, 6);
    expect((left[0]!.y0 + left[0]!.y1) / 2).toBeLessThan(0);
    // (A space keeps its room, draws nothing; a character the face lacks comes from the numerals or the typed face, one none
    // has is left out.)
    expect(layoutText(atlas, 'A B', { face: 'stencil', px: 32 })).toHaveLength(2);
    expect(layoutText(atlas, 'HOG 2', { face: 'stencil', px: 32 })[3]!.cell).toBe(atlas.cells.get('digits2'));
    expect(layoutText(atlas, 'a', { face: 'stencil', px: 32 })[0]!.cell).toBe(atlas.cells.get('typeda'));
    expect(layoutText(atlas, 'é', { face: 'stencil', px: 32 })).toHaveLength(0);
  });
});

describe('a fallback character matched to its host', () => {
  it('takes the host face capital height and stroke weight: a smaller, thinner numeral scaled up and made bolder', () => {
    /** A bar `h` px tall and `w` px wide standing on the baseline. */
    const bar = (h: number, w: number) => { const a = new Float32Array(CELL * CELL); for (let y = BASE - h; y < BASE; y++) for (let x = PAD; x < PAD + w; x++) a[y * CELL + x] = 1; return a; };
    const atlas = emptyAtlas();
    fillAtlas(atlas, face => ({ alpha: face === 'digits' ? bar(16, 4) : bar(24, 8), advance: 16 }));
    expect(atlas.measures.stencil!.cap).toBe(24);
    expect(atlas.measures.digits!.cap).toBe(16);
    const [h, , , two] = layoutText(atlas, 'HOG 2', { face: 'stencil', px: 32 });
    // (Scaled by 24 / 16 about its baseline, its advance too; bolder by half the strokes' difference at that scale.)
    expect((two!.y1 - two!.y0) / (h!.y1 - h!.y0)).toBeCloseTo(1.5, 6);
    const baseline = (0.7 * 32) / 2;
    expect(two!.y1 - baseline).toBeCloseTo((h!.y1 - baseline) * 1.5, 6);
    expect(two!.bold).toBeCloseTo((atlas.measures.stencil!.stroke - atlas.measures.digits!.stroke * 1.5) / 2, 6);
    expect(h!.bold).toBe(0);
  });
});

describe('a mixed string', () => {
  it('gives every character of a stencil tag with numerals a cell and an advance, in order', () => {
    const atlas = emptyAtlas();
    fillAtlas(atlas, boxes);
    const text = 'HOG 2-12', placed = layoutText(atlas, text, { face: 'stencil', px: 32 }), drawn = [...text].filter(c => c !== ' ');
    expect(placed).toHaveLength(drawn.length);
    placed.forEach((g, k) => {
      const char = drawn[k]!, cell = atlas.cells.get(`stencil${char}`) ?? atlas.cells.get(`digits${char}`);
      expect(g.cell).toBe(cell);
      expect(g.cell.advance).toBeGreaterThan(0);
      if (k) expect(g.x0).toBeGreaterThan(placed[k - 1]!.x0);
    });
    // (The 2 is the numerals' own, after the space's room.)
    expect(placed[3]!.cell).toBe(atlas.cells.get('digits2'));
    expect(placed[3]!.x0 - placed[2]!.x0).toBeCloseTo(32, 6);
  });
});

describe('a board printed on a surface', () => {
  it('writes its text, lines and curves, and sends them again only when they changed', () => {
    const atlas = emptyAtlas();
    fillAtlas(atlas, boxes);
    const board = printBoard(8, atlas), data = board.texture.image.data as Float32Array;
    board.begin();
    board.text({ x: 0.5, y: 0.5 }, '12', { face: 'digits', px: 0.2, align: 'right', ink: { rgb: '255,255,255', outline: 0.01 } });
    board.polyline([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], { rgb: '255,0,0', width: 0.02 });
    board.quad({ x: 0, y: 1 }, { x: 0.5, y: 0.6 }, { x: 1, y: 1 }, { rgb: '0,0,255', width: 0.02 });
    board.end();
    expect(board.count.value).toBe(5);
    expect([0, 1, 2, 3, 4].map(k => data[k * PRINT_TEXELS * 4])).toEqual([PRINT.glyph, PRINT.glyph, PRINT.segment, PRINT.segment, PRINT.quad]);
    // (A white ink stays white in the surface's light; the width is in the square's units.)
    expect(data[2 * PRINT_TEXELS * 4 + 9]).toBeCloseTo(0.02, 6);
    expect(data[10]).toBeCloseTo(1, 4);
    const version = board.texture.version;
    board.begin();
    board.text({ x: 0.5, y: 0.5 }, '12', { face: 'digits', px: 0.2, align: 'right', ink: { rgb: '255,255,255', outline: 0.01 } });
    board.polyline([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], { rgb: '255,0,0', width: 0.02 });
    board.quad({ x: 0, y: 1 }, { x: 0.5, y: 0.6 }, { x: 1, y: 1 }, { rgb: '0,0,255', width: 0.02 });
    board.end();
    expect(board.texture.version).toBe(version);
  });
});
