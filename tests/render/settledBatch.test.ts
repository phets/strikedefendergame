/**
 * The fallen houses' settled piles drawn together (a video game's destruction, src/render/destruction/settledBatch.ts):
 * piles of different houses on one face's batch, each in its place with its own slot; a pile taken away kills only its
 * slot and shows its mesh again; the embers follow its house's heat; a mostly dead batch is made again.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createSettledBatch, isFlat, pileLodStats, setPileLod } from '../../src/render/destruction/settledBatch';
import type { PaintData } from '../../src/render/destruction/collapsePaint';

const tex = () => new THREE.DataTexture(new Uint8Array(4), 1, 1);
const T = { albedo: tex(), normal: tex(), orm: tex(), weather: tex() } as never;

/** A house's paint (as the painter makes it), its heat `heat`. */
const paintOf = (heat = 0): PaintData => ({ wallA: new THREE.Vector2(0.1, 0.2), wallB: new THREE.Vector2(-1, -1), roof: new THREE.Vector2(0.3, 0.4), toWall: new THREE.Vector2(0.5, 0.6), toRoof: new THREE.Vector2(0.7, 0.8), wallTint: new THREE.Vector3(1, 0.9, 0.8), roofTint: new THREE.Vector3(0.7, 0.6, 0.5), middle: new THREE.Vector3(5, 0, -5), reach: 12, heat });

/** A settled pile's mesh: a box at `x`, its paint `paint`. */
const pileAt = (x: number, paint: PaintData) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); m.position.set(x, 0, 0); m.userData = { paint, isSettled: true }; m.updateMatrixWorld(true); return m; };

/** Batch `b`'s face mesh named `face`. */
const meshOf = (b: ReturnType<typeof createSettledBatch>, face: string) => b.group.children.find(o => o.name === `settled ${face}`) as THREE.Mesh;

describe('the settled piles\' batch', () => {
  it('puts two houses\' piles in one mesh, each in its place on its own slot, and hides them where they were', () => {
    const b = createSettledBatch(T), a = pileAt(0, paintOf()), c = pileAt(50, paintOf());
    b.add(a, 'house', {});
    b.add(c, 'house', {});
    // (In line, drawn on their own, till the frame's copying.)
    expect(a.visible).toBe(true);
    expect(b.waiting()).toBe(2);
    b.update();
    expect(b.group.children.filter(o => o.visible)).toHaveLength(1);
    const g = meshOf(b, 'house').geometry, pos = g.getAttribute('position'), slot = g.getAttribute('slot');
    expect(g.drawRange.count).toBe(2 * 36);
    expect(a.visible).toBe(false);
    expect(c.visible).toBe(false);
    // (The second pile's vertices 50 m along, on slot 1; the first's round 0 on slot 0.)
    const ox = meshOf(b, 'house').position.x;
    expect(Math.abs(pos.getX(24) + ox - 50)).toBeCloseTo(0.5);
    // (Stored about its cell's middle, not the world's: float32 keeps millimetres.)
    expect(ox).toBe(128);
    expect(slot.getX(0)).toBe(0);
    expect(slot.getX(24)).toBe(1);
    // (Culled as its piles were: its bounds round both, 50 m apart.)
    expect(g.boundingSphere!.radius).toBeGreaterThan(25);
    expect(g.boundingSphere!.center.x + ox).toBeCloseTo(25);
    // (Four vertex buffers only: WebGPU allows eight; the paint is the slot's, in its texture.)
    expect(Object.keys(g.attributes).sort()).toEqual(['normal', 'position', 'slot', 'uv']);
  });

  it('takes one house\'s pile away: its slot dead, its mesh shown, the other standing', () => {
    const b = createSettledBatch(T), a = pileAt(0, paintOf()), c = pileAt(50, paintOf()), d = pileAt(90, paintOf());
    for (const m of [a, c, d]) b.add(m, 'core', {});
    b.update();
    b.remove([c]);
    expect(c.visible).toBe(true);
    expect(b.count()).toBe(2);
    expect(a.visible).toBe(false);
  });

  it('follows each house\'s embers', () => {
    const b = createSettledBatch(T), p = paintOf(0.8), a = pileAt(0, p);
    b.add(a, 'core', {});
    b.update();
    expect(b.count()).toBe(1);
    const was = b.sends();
    p.heat = 0.2;
    b.update();
    expect(b.sends()).toBe(was + 1);
    // (Sent in steps of 1/64: a heat moving less than half a step leaves the texture unsent, as the embers die slowly.)
    p.heat = 0.2 + 0.004;
    b.update();
    expect(b.sends()).toBe(was + 1);
    b.update();
    expect(b.sends()).toBe(was + 1);
  });

  it('makes a mostly dead batch again from its standing piles', () => {
    const b = createSettledBatch(T), piles = [0, 1, 2, 3].map(k => pileAt(k * 10, paintOf()));
    for (const m of piles) b.add(m, 'inside', {});
    b.update();
    b.remove(piles.slice(0, 3));
    // (Made again over the next frames: the standing pile drawn on its own till then.)
    expect(piles[3]!.visible).toBe(true);
    b.update();
    const g = meshOf(b, 'inside').geometry;
    // (Three of four dead: past half, made again of the one standing.)
    expect(g.drawRange.count).toBe(36);
    expect(Math.abs(g.getAttribute('position').getX(0) + meshOf(b, 'inside').position.x - 30)).toBeCloseTo(0.5);
    expect(piles[3]!.visible).toBe(false);
  });

  it('empties on a reset, every pile shown again', () => {
    const b = createSettledBatch(T), a = pileAt(0, paintOf());
    b.add(a, 'house', {});
    b.update();
    b.reset();
    expect(a.visible).toBe(true);
    expect(b.count()).toBe(0);
    expect(b.group.children.length).toBe(0);
  });

  it('copies no more than its budget a frame, the rest drawn on their own till later frames', () => {
    // (Thirty piles of 10,000 vertices: two a frame under the 20,000 budget.)
    const b = createSettledBatch(T), big = () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 99, 99)); m.userData = { paint: paintOf(), isSettled: true }; return m; };
    const piles = Array.from({ length: 30 }, big);
    expect(piles[0]!.geometry.getAttribute('position').count).toBe(10_000);
    for (const m of piles) b.add(m, 'house', {});
    b.update();
    expect(b.count()).toBe(2);
    expect(piles.filter(m => m.visible)).toHaveLength(28);
    for (let k = 0; k < 14; k++) b.update();
    expect(b.count()).toBe(30);
    expect(b.waiting()).toBe(0);
  });

  it('fills a cell in chunks: a full one kept as it is, the next piles in a new one, the faces together', () => {
    // (Doubling a cell without end copied its whole contents into new buffers: frames of 100 to 280 ms in EAST QUARTER.)
    const b = createSettledBatch(T), big = () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 99, 99)); m.userData = { paint: paintOf(), isSettled: true }; return m; };
    const piles = Array.from({ length: 30 }, big);
    for (const m of piles) b.add(m, 'house', {});
    for (let k = 0; k < 15; k++) b.update();
    expect(b.count()).toBe(30);
    // (A chunk's indices, 3 × 524,288, hold twenty-seven of these piles (58,212 indices each): thirty piles in two chunks,
    // each chunk's three faces made together after the last's.)
    const per = piles[0]!.geometry.getIndex()!.count, fit = Math.floor((3 * 524_288) / per), houses = b.group.children.filter(o => o.name === 'settled house') as THREE.Mesh[];
    expect(houses).toHaveLength(Math.ceil(30 / fit));
    expect(houses.map(h => h.geometry.drawRange.count)).toEqual(houses.map((_, k) => Math.min(fit, 30 - k * fit) * per));
    expect(b.group.children.map(o => o.name)).toEqual(houses.flatMap(() => ['settled house', 'settled core', 'settled inside']));
    // (A full chunk is no longer copied: piles added after it filled leave it as it was.)
    const kept = houses[0]!.geometry.getAttribute('position');
    const more = Array.from({ length: 2 }, big);
    for (const m of more) b.add(m, 'house', {});
    b.update();
    expect((b.group.children.filter(o => o.name === 'settled house')[0] as THREE.Mesh).geometry.getAttribute('position')).toBe(kept);
  });

  it("turns a mirrored pile's triangles back, so its faces face as they did", () => {
    // (One box mirrored in x: its first triangle's winding reversed in the batch, its corners where the mirror put them.)
    const b = createSettledBatch(T), a = pileAt(10, paintOf());
    a.scale.set(-1, 1, 1); a.updateMatrixWorld(true);
    b.add(a, 'house', {});
    b.update();
    const g = meshOf(b, 'house').geometry, src = a.geometry.getIndex()!, idx = g.getIndex()!;
    expect([idx.getX(0), idx.getX(1), idx.getX(2)]).toEqual([src.getX(0), src.getX(2), src.getX(1)]);
    // (Its face's normal, from the batch's winding, the mirrored box's own: out of the box.)
    const p = g.getAttribute('position'), v = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(p, idx.getX(k)));
    const n = new THREE.Vector3().crossVectors(v[1]!.clone().sub(v[0]!), v[2]!.clone().sub(v[0]!)).normalize();
    const nor = new THREE.Vector3().fromBufferAttribute(g.getAttribute('normal'), idx.getX(0));
    expect(n.dot(nor)).toBeGreaterThan(0.99);
  });

  it("keeps a piece's faces and its insides in one cell, about one middle, by the piece's own place", () => {
    // (A piece at 250 m, its house faces reaching past the cell's edge at 256, its insides not: one origin for both.)
    const b = createSettledBatch(T), p = paintOf(), piece = new THREE.Group();
    piece.position.set(250, 0, 0);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(10, 0, 0)), inside = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    for (const m of [wall, inside]) { m.userData = { paint: p, isSettled: true }; piece.add(m); }
    piece.updateMatrixWorld(true);
    b.add(wall, 'house', {}); b.add(inside, 'inside', {});
    b.update();
    expect(meshOf(b, 'house').position.x).toBe(meshOf(b, 'inside').position.x);
    // (Made together in the bakes' order: house first, so drawn first where they lie on each other, as before.)
    expect(b.group.children.map(o => o.name)).toEqual(['settled house', 'settled core', 'settled inside']);
  });

  it('leaves out a pile\'s triangles with no area, keeping the rest in their winding', () => {
    const b = createSettledBatch(T), m = pileAt(0, paintOf()), g = m.geometry, I = g.getIndex()!;
    // (Its second triangle squashed onto a line: its third corner where its first is.)
    const [p, q] = [I.getX(3), I.getX(5)], pos = g.getAttribute('position');
    pos.setXYZ(q, pos.getX(p), pos.getY(p), pos.getZ(p));
    const tris = [...Array(I.count / 3).keys()].map(t => [0, 1, 2].map(j => I.getX(3 * t + j)));
    const live = tris.filter(k => !isFlat(pos.array, k[0]!, k[1]!, k[2]!)), flat = tris.length - live.length;
    b.add(m, 'house', {});
    b.update();
    const mg = meshOf(b, 'house').geometry;
    expect(flat).toBeGreaterThan(0);
    expect(mg.drawRange.count).toBe(36 - 3 * flat);
    // (The others as they were, in their order and winding.)
    expect([...Array(mg.drawRange.count).keys()].map(j => mg.getIndex()!.getX(j))).toEqual(live.flat());
  });

  it('knows a triangle with no area', () => {
    expect(isFlat([0, 0, 0, 1, 0, 0, 0, 1, 0], 0, 1, 2)).toBe(false);
    expect(isFlat([0, 0, 0, 1, 0, 0, 2, 0, 0], 0, 1, 2)).toBe(true);
    expect(isFlat([0, 0, 0, 0, 0, 0, 0, 1, 0], 0, 1, 2)).toBe(true);
    expect(isFlat([0, 0, 0, 0.001, 0, 0, 0, 0.001, 0], 0, 1, 2)).toBe(false);
  });

  it('draws a far cell from its far detail (corners within a cube as one), a near one in full, with a band at the line', () => {
    const b = createSettledBatch(T), big = pileAt(0, paintOf()), tiny = pileAt(0, paintOf());
    // (A pile of a centimetre in one 0.4 m cube of its cell: folded away in the far detail.)
    tiny.geometry = new THREE.BoxGeometry(0.01, 0.01, 0.01); tiny.position.set(128.2, 0.2, 128.2); tiny.updateMatrixWorld(true);
    big.position.set(100, 0, 100); big.updateMatrixWorld(true);
    b.add(big, 'house', {}); b.add(tiny, 'house', {});
    b.update();
    const m = meshOf(b, 'house'), full = m.geometry, stats = pileLodStats();
    expect(stats.full).toBe(24);
    expect(stats.far).toBeLessThan(24);
    expect(stats.far).toBeGreaterThan(0);
    const camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene();
    b.group.updateMatrixWorld(true);
    const at = (d: number) => { camera.position.set(100, d, 100); camera.updateMatrixWorld(true); m.onBeforeRender(null as never, scene, camera, m.geometry, m.material as THREE.Material, null as never); return m.geometry === full ? 'full' : 'far'; };
    expect(at(50)).toBe('full');
    expect(at(160)).toBe('full');
    expect(at(170)).toBe('far');
    expect(at(140)).toBe('far');
    expect(at(130)).toBe('full');
    // (The far detail's triangles index the same vertices; the shadow pass changes nothing.)
    expect(at(300)).toBe('far');
    scene.overrideMaterial = new THREE.MeshBasicMaterial();
    camera.position.set(100, 1, 100); camera.updateMatrixWorld(true);
    m.onBeforeRender(null as never, scene, camera, m.geometry, m.material as THREE.Material, null as never);
    expect(m.geometry === full).toBe(false);
    scene.overrideMaterial = null;
    setPileLod(false);
    expect(at(300)).toBe('full');
    setPileLod(true);
  });
});
