/**
 * Still matrices (in the strike video game; src/render/core/stillMatrices.ts, C2 of the graphics plan): what is held
 * still keeps the matrix it had, moves with a parent that moves, and moves again once let; a fall's settled pile is
 * held still whole (settle.ts), its place the same as before.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { holdOne, holdStill, matrixCensus, setHeld } from '../../src/render/core/stillMatrices';
import { settle } from '../../src/render/destruction/settle';
import { boneClip, pose } from '../../src/render/destruction/boneClip';

/** A scene, a moving parent and a held tree under it: a group, a mesh and a rotor. */
function rig() {
  const scene = new THREE.Scene(), parent = new THREE.Group(), held = new THREE.Group(), mesh = new THREE.Object3D(), rotor = new THREE.Object3D();
  scene.add(parent); parent.add(held); held.add(mesh, rotor);
  held.position.set(1, 2, 3); mesh.position.set(0, 1, 0); rotor.position.set(0, 0, 1);
  return { scene, parent, held, mesh, rotor };
}

describe('still matrices', () => {
  it('holds a tree where it stands, composed once, its moving part left moving', () => {
    const { scene, held, mesh, rotor } = rig();
    holdStill(held, o => o === rotor);
    expect([held.matrixAutoUpdate, mesh.matrixAutoUpdate, rotor.matrixAutoUpdate]).toEqual([false, false, true]);
    scene.updateMatrixWorld();
    expect(mesh.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([1, 3, 3]);
    // (A held object's place changed without composing it: the walk leaves its matrix as it was.)
    mesh.position.set(9, 9, 9);
    scene.updateMatrixWorld();
    expect(mesh.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([1, 3, 3]);
    // (The moving part follows its own place every walk.)
    rotor.position.set(0, 0, 5);
    scene.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(rotor.matrixWorld).toArray()).toEqual([1, 2, 8]);
  });

  it('keeps a held tree following a parent that moves', () => {
    const { scene, parent, held, mesh } = rig();
    holdStill(held);
    scene.updateMatrixWorld();
    parent.position.set(10, 0, 0);
    scene.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).toArray()).toEqual([11, 3, 3]);
  });

  it('composes a held object once more where it is placed (holdOne), and the measures switch lets it move and holds it again', () => {
    const { scene, held, mesh } = rig();
    holdStill(held);
    held.position.set(5, 0, 0);
    holdOne(held);
    scene.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).toArray()).toEqual([5, 1, 0]);
    setHeld(scene, false);
    expect([held.matrixAutoUpdate, mesh.matrixAutoUpdate]).toEqual([true, true]);
    mesh.position.set(0, 4, 0);
    scene.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).toArray()).toEqual([5, 4, 0]);
    setHeld(scene, true);
    expect(matrixCensus(scene)).toEqual({ objects: 5, autoMatrix: 2 });
    mesh.position.set(0, 9, 0);
    scene.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).toArray()).toEqual([5, 4, 0]);
  });

  it('counts the objects and those composed every walk', () => {
    const { scene, held, rotor } = rig();
    expect(matrixCensus(scene)).toEqual({ objects: 5, autoMatrix: 5 });
    holdStill(held, o => o === rotor);
    expect(matrixCensus(scene)).toEqual({ objects: 5, autoMatrix: 3 });
  });

  it('holds a fall\'s settled pile still whole, its vertices where the pose left them', () => {
    // (One triangle on one bone, the bone moved up 2 m: the settled mesh's vertices raised 2 m, every object held.)
    const root = new THREE.Group(), bone = new THREE.Bone(), geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const skinned = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicNodeMaterial());
    root.add(bone, skinned);
    skinned.bind(new THREE.Skeleton([bone]));
    bone.position.y = 2;
    settle(root);
    const still = root.children.find(o => (o as THREE.Mesh).isMesh) as THREE.Mesh;
    expect((still as THREE.SkinnedMesh).isSkinnedMesh).toBeFalsy();
    expect(Array.from(still.geometry.getAttribute('position').array)).toEqual([0, 2, 0, 1, 2, 0, 0, 3, 0]);
    // (Its bone taken out of the scene graph: root and settled mesh, both held.)
    expect(matrixCensus(root)).toEqual({ objects: 2, autoMatrix: 0 });
  });

  it("takes a settled pile's bone trees out of the scene graph (out of every walk), its mesh drawn", () => {
    // (A bone tree of two, the mesh beside it: the tree taken out, hidden it was still entered by every walk; a tree
    // holding the mesh kept.)
    const root = new THREE.Group(), bone = new THREE.Bone(), tip = new THREE.Bone(), geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(12).fill(0), 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const skinned = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicNodeMaterial());
    bone.add(tip);
    root.add(bone, skinned);
    skinned.bind(new THREE.Skeleton([bone, tip]));
    settle(root);
    const still = root.children.find(o => (o as THREE.Mesh).isMesh)!;
    expect(bone.parent).toBeNull();
    expect(root.children).toEqual([still]);
    expect(still.visible).toBe(true);
    // (A mesh under its own bone (a glTF's way): that tree kept, drawn.)
    const r2 = new THREE.Group(), b2 = new THREE.Bone(), s2 = new THREE.SkinnedMesh(geometry.clone(), new THREE.MeshBasicNodeMaterial());
    r2.add(b2); b2.add(s2); s2.bind(new THREE.Skeleton([b2]));
    settle(r2);
    expect(b2.parent).toBe(r2);
    expect(b2.visible).toBe(true);
  });

  it('moves a held bone where a fall poses it, and leaves it there between poses', () => {
    const root = new THREE.Group(), bone = new THREE.Bone();
    bone.name = 'piece';
    root.add(bone);
    holdStill(root);
    const clip = boneClip(root, new THREE.AnimationClip('collapse', 1, [new THREE.VectorKeyframeTrack('piece.position', [0, 1], [0, 0, 0, 0, -4, 0])]));
    pose(clip, 0.5);
    root.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld).toArray()).toEqual([0, -2, 0]);
    expect(bone.matrixAutoUpdate).toBe(false);
    pose(clip, 1);
    root.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld).toArray()).toEqual([0, -4, 0]);
  });
});
