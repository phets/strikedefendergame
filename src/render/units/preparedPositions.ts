/**
 * The prepared positions on the look (the Architect's Piece 3 spots: Snapshot.prepared): 3D MODELS' built-up fighting
 * position (packed/positions/position.glb: a dug pad, an earth parapet round its front and sides, sandbags on its crest,
 * two marker stakes at its open rear) at each spot, its parapet's front the way the spot faces, at the vehicles' 1.5 ×
 * life so a placed vehicle sits hull-down in it (the game places it on the spot: lookUnits.ts drapes it on the ground,
 * the pad's floor 4 cm up). Empty, its air-recognition panel lies across its entrance (recognitionPanels.ts); filled, the
 * vehicle in it carries the panel on its deck. Its level by its size on the screen; a little sunk, as its README asks
 * (its apron's edge is a 4 cm step).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { createGltfLoader } from '../core/ktx2';
import { holdStill, walkedWhileShown } from '../core/stillMatrices';
import type { PreparedPose } from '../view';
import type { HeightFn, MetresPerPx } from '../types';

/** The drawn size over the model's (the vehicles' 1.5 × life); how far it is sunk into the ground, m. */
const SCALE = 1.5, SINK = 0.08;
/** The model's length on the screen from which its near level is drawn, and under which its far one, px. */
const LEVEL_PX = { near: 220, far: 45 } as const;
/** The most positions drawn. */
const MAX = 16;

/** The prepared positions' layer: the model at `url` added to `scene` MAX times, hidden until a spot is given;
 * `surfaceAt` the drawn ground. */
export async function createPreparedPositions(scene: THREE.Scene, url: string, surfaceAt: HeightFn) {
  let source: THREE.Object3D | null = null;
  try { source = (await createGltfLoader().loadAsync(url)).scene; } catch (e) { console.warn(`the prepared position did not load: ${String(e)}`); }
  const length = ((source?.children[0]?.userData as { size?: { length: number } } | undefined)?.size?.length) ?? 12.75;
  const pool = source ? Array.from({ length: MAX }, () => {
    const root = source!.clone(true);
    root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    root.visible = false;
    root.scale.setScalar(SCALE);
    // (Its parts never move, only it: held still under it, and the whole passed over by the matrix walk while no spot
    // shows it (16 of 7 parts, composed every walk for nothing): core/stillMatrices.ts.)
    for (const part of root.children) holdStill(part);
    walkedWhileShown(root);
    scene.add(root);
    return { root, levels: ['near', 'middle', 'far'].map(n => root.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o) };
  }) : [];
  return {
    /** Each spot in `prepared` drawn (`metresPerPx` the metres a screen pixel covers at a point). */
    update(prepared: readonly PreparedPose[], metresPerPx: MetresPerPx) {
      pool.forEach((one, k) => {
        const sp = prepared[k];
        one.root.visible = !!sp;
        if (!sp) return;
        const z = surfaceAt(sp.x, sp.y), px = (length * SCALE) / metresPerPx(sp.x, sp.y, z);
        one.root.position.set(sp.x, z - SINK, -sp.y);
        one.root.rotation.set(0, -sp.heading, 0);
        one.levels.forEach((l, j) => { l.visible = j === (px >= LEVEL_PX.near ? 0 : px < LEVEL_PX.far ? 2 : 1); });
      });
    },
    dispose() { for (const one of pool) scene.remove(one.root); },
  };
}
