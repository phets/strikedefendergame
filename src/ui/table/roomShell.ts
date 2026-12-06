/**
 * The map room's shell (a video game's chapter screen): its measures along the room, and the bunker's floor, back wall,
 * end wall, ceiling and its beams, and the painted guard stripe along the walk.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { concrete, mapsOf } from './roomMaterials';
import { paint } from './tableArt';

/** The tables' spacing along the room, m; the back wall's z, the ceiling's height, m. */
export const SPACING_M = 4.6;
export const WALL_Z_M = -3.3, CEILING_M = 4.8;

/** The bunker's floor, walls and ceiling with its beams in `scene`, from `start` to `end` along the room (`span` m),
 * their concrete read with `ktx2`. */
export async function buildShell(scene: THREE.Scene, ktx2: KTX2Loader, start: number, end: number, span: number): Promise<void> {
  // The bunker: floor, back wall, end wall, ceiling and its beams; a painted guard stripe along the walk.
  const [floorMaps, wallMaps] = await Promise.all([mapsOf(ktx2, 'floor'), mapsOf(ktx2, 'wall')]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span, 14), concrete(floorMaps, 1.6, 'xz', 0.42, 0.4));
  floor.rotation.x = -Math.PI / 2; floor.position.set(start + span / 2, 0, 3.7); floor.receiveShadow = true;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(span, CEILING_M), concrete(wallMaps, 2.5, 'xy', 0.62));
  wall.position.set(start + span / 2, CEILING_M / 2, WALL_Z_M); wall.receiveShadow = true;
  const endWall = new THREE.Mesh(new THREE.PlaneGeometry(14, CEILING_M), concrete(wallMaps, 2.5, 'zy', 0.62));
  endWall.rotation.y = -Math.PI / 2; endWall.position.set(end, CEILING_M / 2, 3.7);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(span, 14), concrete(wallMaps, 2.5, 'xz', 0.45));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(start + span / 2, CEILING_M, 3.7);
  scene.add(floor, wall, endWall, ceiling);
  const beamMaterial = concrete(wallMaps, 2.5, 'zy', 0.5);
  for (let x = start + 1.2; x < end; x += SPACING_M / 2) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 14), beamMaterial);
    beam.position.set(x, CEILING_M - 0.2, 3.7); beam.receiveShadow = true;
    scene.add(beam);
  }
}

/** The painted guard stripe along the walk in `scene`, from `start` the room's `span` m long. */
export function guardStripe(scene: THREE.Scene, start: number, span: number): void {
  const stripe = paint(512, 32, p => { p.fill('#161616'); for (let x = -32; x < 512; x += 64) { p.g.fillStyle = '#c9a91a'; p.g.beginPath(); p.g.moveTo(x, 32); p.g.lineTo(x + 32, 0); p.g.lineTo(x + 64, 0); p.g.lineTo(x + 32, 32); p.g.fill(); } p.grain(0.3, 4); }).texture;
  stripe.wrapS = THREE.RepeatWrapping; stripe.repeat.set(span / 1.6, 1);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(span, 0.1), new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.9 }));
  walk.rotation.x = -Math.PI / 2; walk.position.set(start + span / 2, 0.002, 2.1);
  scene.add(walk);
}
