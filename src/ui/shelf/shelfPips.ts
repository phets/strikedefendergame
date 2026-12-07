/**
 * The unit shelf's pips drawn as two instanced meshes a bead's shape, the lit and the dark (in the strike video game;
 * C3, the CPU cut, 2026-12-07): the shelf is drawn most frames of a busy wave, its picture and its lamp's shadow, and
 * its three dozen pips, each a mesh of its own, were three dozen draws' whole work in each. The pips stay what the shelf's
 * code sets (shown or not, lit or not: slotShow.ts, shelfStore.ts) on a layer no camera draws; before each draw the
 * shown ones are written as the instances, lit (an emissive light on) or dark. The measures' switch (cpuCut.ts) draws
 * them one by one again.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { followCpuCut } from '../../render/core/cpuCut';

/** The layer no camera draws: the pips' own, while the board draws them. */
const UNDRAWN = 31;

/** Whether `o` and every parent above it are shown. */
const isShown = (o: THREE.Object3D): boolean => { for (let at: THREE.Object3D | null = o; at; at = at.parent) if (!at.visible) return false; return true; };
/** Whether pip `p` is lit: its emissive light on. */
const isLit = (p: THREE.Mesh): boolean => { const m = p.material as THREE.MeshStandardMaterial; return m.emissiveIntensity > 0 && m.emissive.getHex() !== 0; };

/** `pips` (in `scene`) drawn as instances: a lit and a dark instanced mesh for each bead shape. Returns `write()`, to
 * call before each draw (the shown pips' places and lights then). */
export function pipBoard(scene: THREE.Scene, pips: readonly THREE.Mesh[]): { write(): void } {
  const byShape = new Map<THREE.BufferGeometry, THREE.Mesh[]>();
  for (const p of pips) byShape.set(p.geometry, [...(byShape.get(p.geometry) ?? []), p]);
  const boards = [...byShape].map(([geometry, list]) => {
    const base = list[0]!.material as THREE.MeshStandardMaterial;
    const lit = base.clone(), dark = base.clone();
    lit.emissive.set(0xffc870); lit.emissiveIntensity = 1.6;
    dark.emissive.set(0x000000); dark.emissiveIntensity = 0;
    const make = (material: THREE.Material) => { const m = new THREE.InstancedMesh(geometry, material, list.length); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.name = 'pips'; scene.add(m); return m; };
    return { list, lit: make(lit), dark: make(dark) };
  });
  let isOn = true, isFirst = true;
  followCpuCut(on => {
    isOn = on;
    for (const p of pips) p.layers.set(on ? UNDRAWN : 0);
    for (const b of boards) b.lit.visible = b.dark.visible = on;
  });
  return {
    write() {
      if (!isOn) return;
      for (const b of boards) {
        let lit = 0, dark = 0;
        for (const p of b.list) {
          // (The first draw, the warm-up's: every pip in both, so both are built.)
          if (!isFirst && !isShown(p)) continue;
          p.updateWorldMatrix(true, false);
          if (isFirst || isLit(p)) b.lit.setMatrixAt(lit++, p.matrixWorld);
          if (isFirst || !isLit(p)) b.dark.setMatrixAt(dark++, p.matrixWorld);
        }
        b.lit.count = lit; b.dark.count = dark;
        b.lit.instanceMatrix.needsUpdate = b.dark.instanceMatrix.needsUpdate = true;
      }
      isFirst = false;
    },
  };
}
