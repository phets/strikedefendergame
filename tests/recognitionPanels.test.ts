/**
 * The air-recognition panels (src/render/units/recognitionPanels.ts): one across the entrance of each empty prepared
 * position and none at a filled one, one on each of our vehicles' decks and none on theirs, each keeping a least size on
 * the screen that grows no more far away.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { createRecognitionPanels } from '../src/render/units/recognitionPanels';

const unit = (side: 'ours' | 'theirs' | undefined, health = 1) => ({ id: 'u', type: 't72', x: 50, y: 50, z: 0, heading: 0, turret: 0, gun: 0, speed: 0, number: 1, health, body: 5.7, ...(side ? { side } : {}) });
const meshOf = (scene: THREE.Scene) => scene.children[0] as THREE.InstancedMesh;

describe('recognitionPanels', () => {
  it('marks the empty prepared positions behind their middle, not the filled ones', () => {
    const scene = new THREE.Scene(), p = createRecognitionPanels(scene, () => 0);
    p.update([{ id: 'a', x: 0, y: 0, heading: 0, isEmpty: true }, { id: 'b', x: 100, y: 0, heading: 0, isEmpty: false }], [], () => 0.1);
    const m = new THREE.Matrix4();
    expect(meshOf(scene).count).toBe(1);
    meshOf(scene).getMatrixAt(0, m);
    // (Facing north, its entrance is to the south: three's z is the rules' −y.)
    expect(m.elements[14]).toBeGreaterThan(5);
  });
  it('marks ours on the deck, never theirs, nor a wreck', () => {
    const scene = new THREE.Scene(), p = createRecognitionPanels(scene, () => 0);
    p.update([], [unit('ours'), unit('theirs'), unit(undefined), unit('ours', 0)], () => 0.1);
    expect(meshOf(scene).count).toBe(1);
  });
  it('keeps a least size on the screen, growing no more beyond about 1,600 m', () => {
    const scene = new THREE.Scene(), p = createRecognitionPanels(scene, () => 0), m = new THREE.Matrix4(), size = (perPx: number) => {
      p.update([{ id: 'a', x: 0, y: 0, heading: 0, isEmpty: true }], [], () => perPx);
      meshOf(scene).getMatrixAt(0, m);
      return new THREE.Vector3().setFromMatrixScale(m).x;
    };
    expect(size(0.01)).toBe(1);
    expect(size(0.5)).toBeGreaterThan(size(0.2));
    expect(size(3)).toBeCloseTo(size(0.95), 5);
  });
});
