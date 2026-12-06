/**
 * The video game's tests: the marks in the world (src/render/marks/markLayer.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { CELL, emptyAtlas, fillAtlas } from '../src/render/marks/faces';
import { KIND, LIST_ROW, markLayer, SHAPE_ROW, TEXELS, TILES } from '../src/render/marks/markLayer';

// A video game's marks drawn in the 3D world (src/render/marks/markLayer.ts): the frame's shapes written for the last
// pass, binned into the tiles they reach (widened by their width at their distance), held to their anchors where the drawing camera sees them, and found again
// by the presses.

const box = { x0: 0, y0: 0, size: 6400 };
/** A camera 1,000 m up over the box's middle, looking straight down, on a 1280 × 720 view. */
function camera(): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(35, 1280 / 720, 2, 40000);
  c.position.set(3200, 1000, -3200);
  c.lookAt(3200, 0, -3200);
  c.updateMatrixWorld();
  return c;
}
/** The tiles' lists: each ground tile's (i, j) and each screen tile's shapes. */
function listsOf(layer: ReturnType<typeof markLayer>): { ground: Map<string, number[]>; screen: Map<string, number[]> } {
  const heads = layer.gpu.heads.image.data as Float32Array, list = layer.gpu.list.image.data as Float32Array, ground = new Map<string, number[]>(), screen = new Map<string, number[]>();
  for (let j = 0; j < TILES; j++) for (let i = 0; i < TILES * 2; i++) {
    const at = (j * TILES * 2 + i) * 4, start = heads[at]!, n = heads[at + 1]!;
    if (n > 0) (i < TILES ? ground : screen).set(`${i % TILES},${j}`, Array.from(list.subarray(start, start + n)));
  }
  return { ground, screen };
}

describe('the marks in the world', () => {
  it('writes each shape with its kind, its points, its width and its colour', () => {
    const layer = markLayer(box);
    layer.begin();
    layer.ground.segment({ x: 100, y: 200 }, { x: 300, y: 200 }, { rgb: '255,0,0', alpha: 0.5, width: 2, casing: 1.5, under: 0.6, vital: true });
    layer.end(camera(), 1280, 720);
    const d = layer.gpu.shapes.image.data as Float32Array;
    [KIND.segment, 2, 100, 200, 300, 200, 0, 0, 1, 0, -1, 0, 1, 0, 0, 0.5, 0, 0, 1.5, 0.6].forEach((v, k) => expect(d[k]).toBeCloseTo(v, 5));
    expect(SHAPE_ROW * TEXELS).toBe(layer.gpu.shapes.image.width);
  });

  it('bins a ground shape into the tiles its line crosses, and only those', () => {
    const layer = markLayer(box), tile = box.size / TILES;
    layer.begin();
    layer.ground.segment({ x: 3 * tile + 30, y: 10 * tile + 50 }, { x: 6 * tile - 30, y: 10 * tile + 50 }, { rgb: '0,255,0', width: 1 });
    layer.end(camera(), 1280, 720);
    const { ground, screen } = listsOf(layer);
    expect([...ground.keys()].sort()).toEqual(['3,10', '4,10', '5,10']);
    expect(screen.size).toBe(0);
  });

  it('places a shape held to an anchor where the drawing camera sees the anchor', () => {
    const layer = markLayer(box), cam = camera();
    layer.begin();
    const a = layer.anchorAt({ x: 3200, y: 3200, z: 0 });
    layer.screen.segment({ x: 0, y: 0 }, { x: 0, y: -40 }, { rgb: '0,255,0', width: 2, id: 'post' }, a);
    layer.end(cam, 1280, 720);
    const d = layer.gpu.shapes.image.data as Float32Array;
    // (Straight below the camera: the middle of the view.)
    expect(d[2]).toBeCloseTo(640, 0); expect(d[3]).toBeCloseTo(360, 0); expect(d[5]).toBeCloseTo(320, 0);
    expect([...listsOf(layer).screen.keys()].sort()).toEqual(['19,10', '19,11', '19,9', '20,10', '20,11', '20,9']);
    expect(layer.pick({ x: 641, y: 340 }, null, 1)).toBe('post');
    expect(layer.pick({ x: 700, y: 340 }, null, 1)).toBeNull();
  });

  it('finds a ground shape under a press within its slop, the topmost screen shape first', () => {
    const layer = markLayer(box);
    layer.begin();
    layer.ground.arc({ x: 1000, y: 1000 }, 200, 0, 1, { rgb: '0,255,0', width: 2, id: 'ring' });
    layer.screen.disc({ x: 50, y: 50 }, 15, { rgb: '0,0,255', id: 'chip' });
    layer.end(camera(), 1280, 720);
    expect(layer.pick({ x: 50, y: 60 }, { x: 1200, y: 1000 }, 2)).toBe('chip');
    expect(layer.pick({ x: 500, y: 500 }, { x: 1205, y: 1000 }, 2)).toBe('ring');
    expect(layer.pick({ x: 500, y: 500 }, { x: 1100, y: 1000 }, 2)).toBeNull();
  });

  it('sets text as one glyph a character, held to its anchor, its cell written in place of a width', () => {
    const atlas = emptyAtlas();
    fillAtlas(atlas, () => ({ alpha: new Float32Array(CELL * CELL).fill(1), advance: 16 }));
    const layer = markLayer(box, atlas);
    layer.begin();
    const a = layer.anchorAt({ x: 3200, y: 3200, z: 0 });
    layer.screen.text({ x: 0, y: 0 }, '42', { face: 'digits', px: 32, align: 'centre', ink: { rgb: '255,179,64', casing: 1.5, pulse: true, id: 'count' } }, a);
    layer.end(camera(), 1280, 720);
    const d = layer.gpu.shapes.image.data as Float32Array, cell = atlas.cells.get('digits4')!;
    expect(d[0]).toBe(KIND.glyph);
    // (Space 1, the screen, and 4, the pulse.)
    expect(d[1]).toBe(5);
    expect(d[2]).toBeCloseTo(640 - 16 - 8, 3);
    expect(d[6]).toBeCloseTo(cell.u0, 6);
    expect(d[8]).toBeCloseTo(cell.u1, 6);
    expect(layer.gpu.atlas).toBe(atlas.texture);
    expect(layer.pick({ x: 641, y: 360 }, null, 1)).toBe('count');
  });

  it('draws a polyline as segments that carry how far along it each starts, and a curve with its pull', () => {
    const layer = markLayer(box);
    layer.begin();
    layer.ground.polyline([{ x: 100, y: 100 }, { x: 400, y: 100 }, { x: 400, y: 500 }], { rgb: '255,255,255', width: 2, dash: [10, 8] });
    layer.ground.quad({ x: 1000, y: 1000 }, { x: 1100, y: 1000 }, { x: 1200, y: 1000 }, { rgb: '0,0,255', width: 2, id: 'dome' });
    layer.end(camera(), 1280, 720);
    const d = layer.gpu.shapes.image.data as Float32Array, row = TEXELS * 4;
    expect([d[0], d[6], d[row], d[row + 6]]).toEqual([KIND.segment, 0, KIND.segment, 300]);
    // (A straight curve bent a hair, so the shader's closed form holds.)
    expect(d[2 * row]).toBe(KIND.quad);
    expect(d[2 * row + 5]).not.toBe(1000);
    expect(layer.pick({ x: 0, y: 0 }, { x: 1150, y: 1002 }, 2)).toBe('dome');
  });

  it('sends the textures again only when the frame changed', () => {
    const layer = markLayer(box), cam = camera(), drawSegment = () => { layer.begin(); layer.ground.segment({ x: 0, y: 0 }, { x: 10, y: 10 }, { rgb: '1,2,3', width: 1 }); layer.end(cam, 1280, 720); };
    drawSegment();
    const version = layer.gpu.shapes.version;
    drawSegment();
    expect(layer.gpu.shapes.version).toBe(version);
    layer.begin();
    layer.ground.segment({ x: 0, y: 0 }, { x: 20, y: 10 }, { rgb: '1,2,3', width: 1 });
    layer.end(cam, 1280, 720);
    expect(layer.gpu.shapes.version).toBeGreaterThan(version);
    expect(LIST_ROW).toBeGreaterThan(0);
  });
});
