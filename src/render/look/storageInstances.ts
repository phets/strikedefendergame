/**
 * The instanced meshes' matrices kept in storage buffers (a video game; the busy minute's frames, 2026-11-30). three
 * r186 keeps an instanced mesh of up to 1024 instances in a uniform buffer of the object's own group, and writes all of
 * it again for every draw of the mesh, in every pass (the shadow's, the scene's, the anti-aliasing's previous frame
 * too), changed or not: some 8 MB a frame in a battle, and, with the blasts' passes on top, 8 to 10 ms of a frame
 * waiting for the GPU to take them. A storage buffer is sent once when its matrices change (its version), as a larger
 * mesh's attribute is. Every such mesh is given one before its shaders are built (which way it reads its matrices
 * is in its shader); a matrix buffer shared by two meshes stays shared.
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** The uniform buffer's size three keeps an instanced mesh's matrices in, at most, bytes (WebGPU's guaranteed
 * maxUniformBufferBindingSize; three reads the device's, which is this on every desktop card). */
const UNIFORM_LIMIT = 65536;

/** Every instanced mesh under `root` given its matrices in a storage buffer (the same array, so what writes them is
 * unchanged); returns how many were changed. Before the meshes' first draw: a mesh already drawn keeps its shader. */
export function storageInstances(root: THREE.Object3D): number {
  const made = new Map<THREE.InstancedBufferAttribute, THREE.StorageInstancedBufferAttribute>();
  let changed = 0;
  root.traverse(o => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isInstancedMesh) return;
    const was = mesh.instanceMatrix as THREE.InstancedBufferAttribute & { isStorageInstancedBufferAttribute?: boolean };
    // (A larger mesh reads its matrices as vertex attributes, sent only when changed: left as it is.)
    if (was.isStorageInstancedBufferAttribute || was.count * 64 > UNIFORM_LIMIT) return;
    let now = made.get(was);
    if (!now) {
      now = new THREE.StorageInstancedBufferAttribute(was.array as Float32Array, 16);
      now.setUsage(was.usage);
      now.version = was.version;
      made.set(was, now);
    }
    mesh.instanceMatrix = now;
    changed++;
  });
  return changed;
}
