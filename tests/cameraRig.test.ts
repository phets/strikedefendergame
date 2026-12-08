/**
 * The chapter screen's camera rig and hit areas (a video game's map room, src/ui/table/cameraRig.ts and hitLayer.ts):
 * a move eased from where the camera stands, its callbacks along and at the end (once), the drift only once arrived
 * and never while busy, the near plane held in its bounds; the hit areas placed over their things, hidden where their
 * thing is hidden, out of view or of another view, the table's dropped and the room's kept.
 *
 * @module
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { createCameraRig } from '../src/ui/table/cameraRig';
import { createHitLayer } from '../src/ui/table/hitLayer';
import { NEAR_PLANE, type Shot } from '../src/ui/table/tableShots';

const shot = (x: number, y: number, z: number, fov = 40): Shot => ({ pos: new THREE.Vector3(x, y, z), look: new THREE.Vector3(x, 0.9, z - 2), fov });

describe('the camera rig', () => {
  it('eases from where the camera stands to the shot, calling along each frame and then once at the end', () => {
    let now = 0;
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.01, 60), rig = createCameraRig(camera, shot(0, 2, 3), () => now);
    rig.jumpTo(shot(0, 2, 3));
    const along: number[] = [], then = vi.fn();
    rig.moveTo(shot(1, 3, 3, 30), 2, u => along.push(u), then);
    now = 1; rig.place(true, true); rig.arriveIfDone();
    expect(camera.position.x).toBeCloseTo(0.5, 12);
    expect(camera.fov).toBeCloseTo(35, 12);
    expect(then).not.toHaveBeenCalled();
    now = 2; rig.place(true, true); rig.arriveIfDone(); rig.arriveIfDone();
    expect(camera.position.toArray()).toEqual([1, 3, 3]);
    expect(rig.look.toArray()).toEqual([1, 0.9, 1]);
    expect(along).toEqual([0.5, 1]);
    expect(then).toHaveBeenCalledTimes(1);
  });
  it('drifts only once arrived and not busy, more in the room than over the table', () => {
    let now = 0;
    const camera = new THREE.PerspectiveCamera(), rig = createCameraRig(camera, shot(0, 2, 3), () => now);
    rig.jumpTo(shot(0, 2, 3));
    now = 3;
    rig.place(true, true);
    expect(camera.position.x).toBe(0);
    rig.place(false, true);
    const table = camera.position.x;
    rig.place(false, false);
    expect(table).toBeCloseTo(Math.sin(3 * 0.31) * 0.012, 12);
    expect(camera.position.x).toBeCloseTo(Math.sin(3 * 0.31) * 0.03, 12);
  });
  it('holds the near plane between its bounds, and drops its callbacks', () => {
    let now = 0;
    const camera = new THREE.PerspectiveCamera(), rig = createCameraRig(camera, shot(0, 50, 3), () => now);
    rig.jumpTo(shot(0, 50, 3)); rig.place(true, true);
    expect(camera.near).toBe(NEAR_PLANE.most);
    rig.jumpTo(shot(0, 0.5, 3)); rig.place(true, true);
    expect(camera.near).toBe(NEAR_PLANE.least);
    const then = vi.fn();
    rig.moveTo(shot(1, 1, 1), 1, undefined, then);
    rig.drop(); now = 5; rig.arriveIfDone();
    expect(then).not.toHaveBeenCalled();
  });
});

/** A bare element: what the hit layer uses of the page's. */
function element(): Record<string, unknown> {
  const kids: unknown[] = [];
  const el: Record<string, unknown> = { style: {}, dataset: {}, kids, removed: false };
  el.appendChild = (c: unknown) => { kids.push(c); return c; };
  el.replaceChildren = () => { kids.length = 0; };
  el.remove = () => { el.removed = true; };
  return el;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('the hit layer', () => {
  it('places each hit area over its thing in its own view, and drops the table\'s while keeping the room\'s', () => {
    vi.stubGlobal('document', { createElement: element });
    vi.stubGlobal('innerWidth', 1000); vi.stubGlobal('innerHeight', 500);
    const camera = new THREE.PerspectiveCamera(90, 2, 0.1, 100);
    camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
    const world = new THREE.Group(), flag = new THREE.Object3D(), hidden = new THREE.Group(), lens = new THREE.Object3D(), table = new THREE.Object3D();
    hidden.visible = false; hidden.add(lens); world.add(flag, hidden, table);
    world.updateMatrixWorld();
    const layer = createHitLayer(element() as unknown as HTMLElement);
    const f = layer.add(flag, 2, { mission: 'm1' }), l = layer.add(lens, 1, {}), t = layer.add(table, 1, { chapter: '0' }, true);
    layer.place(camera, false, 'table');
    // (90° over 500 px: 10 m away a pixel is 0.04 m, the 2 m flag 50 px, centred.)
    const px = (v: string) => parseFloat(v);
    expect(f.style.display).toBe('');
    expect([f.style.width, f.style.height, f.style.left, f.style.top].map(px).map(v => Math.round(v * 1e6) / 1e6)).toEqual([50, 50, 475, 225]);
    expect(f.dataset.mission).toBe('m1');
    expect(l.style.display).toBe('none');
    expect(t.style.display).toBe('none');
    layer.place(camera, false, 'chooser');
    expect([f.style.display, t.style.display]).toEqual(['none', '']);
    layer.place(camera, true, 'chooser');
    expect(t.style.display).toBe('none');
    layer.dropTable();
    expect(layer.hits.map(h => h.el)).toEqual([t]);
    expect((f as unknown as { removed: boolean }).removed).toBe(true);
    layer.clear();
    expect(layer.hits).toHaveLength(0);
  });
});
