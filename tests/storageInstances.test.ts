/**
 * The video game's tests: the storage buffers' instances (src/render/look/storageInstances.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { storageInstances } from '../src/render/look/storageInstances';

const box = new THREE.BoxGeometry(), mat = new THREE.MeshBasicNodeMaterial();

describe('storageInstances', () => {
  it('moves a small instanced mesh to a storage buffer over the same array', () => {
    const scene = new THREE.Scene(), mesh = new THREE.InstancedMesh(box, mat, 400), array = mesh.instanceMatrix.array;
    scene.add(mesh);
    expect(storageInstances(scene)).toBe(1);
    const now = mesh.instanceMatrix as THREE.InstancedBufferAttribute & { isStorageInstancedBufferAttribute?: boolean };
    expect(now.isStorageInstancedBufferAttribute).toBe(true);
    expect(now.array).toBe(array);
    mesh.setMatrixAt(3, new THREE.Matrix4().makeTranslation(1, 2, 3));
    expect(array[3 * 16 + 12]).toBe(1);
  });
  it('keeps a shared buffer shared, and leaves large meshes and ones done already', () => {
    const scene = new THREE.Scene(), a = new THREE.InstancedMesh(box, mat, 200), b = new THREE.InstancedMesh(box, mat, 200), big = new THREE.InstancedMesh(box, mat, 4000);
    b.instanceMatrix = a.instanceMatrix;
    scene.add(a, b, big);
    expect(storageInstances(scene)).toBe(2);
    expect(b.instanceMatrix).toBe(a.instanceMatrix);
    expect((big.instanceMatrix as { isStorageInstancedBufferAttribute?: boolean }).isStorageInstancedBufferAttribute).toBeUndefined();
    expect(storageInstances(scene)).toBe(0);
  });
});
