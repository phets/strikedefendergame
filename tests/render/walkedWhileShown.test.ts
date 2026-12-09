/**
 * The matrix walk passing over a hidden subtree (in the strike video game; src/render/core/stillMatrices.ts
 * walkedWhileShown): hidden, the walk visits nothing under it; shown again, every world matrix under it is what three's
 * own walk gives (under a scene held still, as the game's is), whatever moved while it was hidden (its root placed, a held part composed again, a moving part).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { expect, test } from 'vitest';
import { holdOne, holdStill, walkedWhileShown } from '../../src/render/core/stillMatrices';

/** A pool member: a root with a held part, a held part under it and a moving rotor. */
function member() {
  const root = new THREE.Group(), part = new THREE.Group(), under = new THREE.Mesh(), rotor = new THREE.Group();
  part.position.set(1, 2, 3); under.position.set(0, 1, 0); rotor.position.set(0, 0, 2);
  root.add(part); part.add(under); root.add(rotor);
  holdStill(root, o => o === rotor);
  return { root, part, under, rotor };
}

/** Each matrix world under `o`, in order. */
const worlds = (o: THREE.Object3D) => { const out: number[][] = []; o.traverse(q => out.push([...q.matrixWorld.elements])); return out; };

test('hidden, nothing under the root is walked; shown, every matrix is three\'s own', () => {
  const scene = new THREE.Scene(), mine = member(), theirs = member();
  walkedWhileShown(mine.root);
  scene.add(mine.root);
  const plain = new THREE.Scene();
  plain.add(theirs.root);
  // (The world's scene and its clipping group are held still in the game: lookView.ts.)
  holdOne(scene); holdOne(plain);
  for (const m of [mine, theirs]) m.root.visible = false;
  scene.updateMatrixWorld(); plain.updateMatrixWorld();
  // (Moved while hidden: the root placed, the held part composed again, the rotor turned.)
  for (const m of [mine, theirs]) {
    m.root.position.set(50, 3, -20); m.root.rotation.set(0, 1.2, 0.1); m.root.updateMatrix();
    m.part.rotation.set(0.3, 0, 0); m.part.updateMatrix();
    m.rotor.rotation.y = 2;
  }
  let visits = 0;
  const own = THREE.Object3D.prototype.updateMatrixWorld;
  THREE.Object3D.prototype.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean) { visits++; own.call(this, force); };
  try { scene.updateMatrixWorld(); } finally { THREE.Object3D.prototype.updateMatrixWorld = own; }
  expect(visits).toBe(1);
  for (const m of [mine, theirs]) m.root.visible = true;
  scene.updateMatrixWorld(); plain.updateMatrixWorld();
  expect(worlds(mine.root)).toEqual(worlds(theirs.root));
  // (And shown, it moves as three's does.)
  for (const m of [mine, theirs]) { m.rotor.rotation.y = 3; m.root.position.x = 60; m.root.updateMatrix(); }
  scene.updateMatrixWorld(); plain.updateMatrixWorld();
  expect(worlds(mine.root)).toEqual(worlds(theirs.root));
});
