/**
 * The stand-in ground (the game track's, until the engine track's renderer replaces it, docs/HOUSE-RULES.md): the
 * area's heights as one mesh, every other cell, coloured by land class, lit by the sun. The frame: the rules' (x east,
 * y north, z up) is three's (x, z, −y).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { LAND, type Area } from '../../area/area';

/** A land class's colour (plain, readable: the look comes with the engine track). */
const CLASS_COLOUR: Record<number, number> = {
  [LAND.grass]: 0x7d9a4f, [LAND.farm]: 0xa9a05c, [LAND.forest]: 0x3f5a2c, [LAND.urban]: 0x8c7f74, [LAND.lake]: 0x4a6d8c,
  [LAND.pond]: 0x4a6d8c, [LAND.wetland]: 0x6b8055, [LAND.shrub]: 0x6f8445, [LAND.bare]: 0xa39a83, [LAND.rock]: 0x8a8780,
};
/** Cells skipped between the mesh's vertices. */
const STRIDE = 2;

/** The area's ground as a mesh in three's frame. */
export function groundMesh(area: Area): THREE.Mesh {
  const g = area.grid, nx = Math.floor((g.nx - 1) / STRIDE) + 1, ny = Math.floor((g.ny - 1) / STRIDE) + 1;
  const pos = new Float32Array(nx * ny * 3), col = new Float32Array(nx * ny * 3), c = new THREE.Color();
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = g.x0 + i * STRIDE * g.step, y = g.y0 + j * STRIDE * g.step;
      pos[3 * k] = x; pos[3 * k + 1] = area.heights[j * STRIDE * g.nx + i * STRIDE]!; pos[3 * k + 2] = -y;
      c.setHex(CLASS_COLOUR[area.classAt(x, y) ?? LAND.grass] ?? CLASS_COLOUR[LAND.grass]!, THREE.SRGBColorSpace);
      col[3 * k] = c.r; col[3 * k + 1] = c.g; col[3 * k + 2] = c.b;
    }
  }
  const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let n = 0;
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      // Wound to face up in three's frame (north is −z).
      idx.set([a, b, d, b, e, d], n); n += 6;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
}
