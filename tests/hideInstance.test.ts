/**
 * hideInstance (a video game's picture: a collapsing house's chimneys and wall-foot pieces hidden): only the changed
 * instance's matrix is sent to the GPU, and nothing when nothing changed.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { hideInstance } from '../src/render/hideInstance';

/** An instanced mesh of `n` instances, each its own translation. */
function mesh(n: number): THREE.InstancedMesh {
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), n);
  for (let k = 0; k < n; k++) inst.setMatrixAt(k, new THREE.Matrix4().makeTranslation(k, 0, 0));
  inst.instanceMatrix.clearUpdateRanges();
  return inst;
}

describe('hideInstance (in the strike video game)', () => {
  it('sends only the hidden instance\'s matrix, and nothing when nothing changes', () => {
    const inst = mesh(1000), m = inst.instanceMatrix, a = m.array as Float32Array;
    const was = m.version;
    hideInstance(inst, 7, true);
    expect(m.version).toBe(was + 1);
    expect(m.updateRanges).toEqual([{ start: 16 * 7, count: 16 }]);
    expect([...a.subarray(16 * 7, 16 * 8)].every(v => v === 0)).toBe(true);
    expect(a[16 * 8 + 12]).toBe(8);
    m.clearUpdateRanges();
    hideInstance(inst, 7, true);
    expect(m.version).toBe(was + 1);
    expect(m.updateRanges).toEqual([]);
  });
  it('puts the instance back as it was', () => {
    const inst = mesh(10), m = inst.instanceMatrix, a = m.array as Float32Array, before = a.slice();
    hideInstance(inst, 3, true);
    m.clearUpdateRanges();
    hideInstance(inst, 3, false);
    expect(m.updateRanges).toEqual([{ start: 48, count: 16 }]);
    expect([...a]).toEqual([...before]);
    m.clearUpdateRanges();
    const v = m.version;
    hideInstance(inst, 3, false);
    expect(m.version).toBe(v);
  });
});
