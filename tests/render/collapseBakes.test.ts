// The houses' collapse bakes read as they stand (in the strike video game; assets/destruction/house-collapse): each
// archetype's size from its real file, meshopt and quantised as packed, against 3D Models' table (README.md), so the
// plan never cuts a building by a bake read in quantised units.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { sizeOf } from '../../src/render/destruction/collapse';

/** Each archetype's footprint as its README gives it, m (length × depth over all). */
const TABLE = { house1: [10, 8], house2: [12, 10], house3: [14, 10], houseL: [12, 13], barn: [24, 14], garage: [7, 5], shed: [4, 3] } as const;

test.each(Object.entries(TABLE))('%s stands at its own size', async (name, [length, depth]) => {
  await MeshoptDecoder.ready;
  const bytes = readFileSync(`assets/destruction/house-collapse/archetypes/${name}/collapse_a.glb`);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const size = sizeOf(gltf.scene);
  // (Within the eaves' and verges' overhang, about a metre a side.)
  expect(size.length).toBeGreaterThan(length - 0.5);
  expect(size.length).toBeLessThan(length + 2.5);
  expect(size.depth).toBeGreaterThan(depth - 0.5);
  expect(size.depth).toBeLessThan(depth + 2.5);
  expect(size.height).toBeGreaterThan(2);
});

test("a bake's own strips found from its faces: house2's plaster and half-timber walls under a clay roof, the barn's boards", async () => {
  const { houseUvs } = await import('../../src/render/destruction/collapse');
  const { bandsOf } = await import('../../src/render/destruction/collapsePaint');
  const trim = JSON.parse(readFileSync('assets/houses/trim.json', 'utf8')) as { strips: { name: string; v0: number; v1: number }[] };
  const band = (name: string) => { const s = trim.strips.find(q => q.name === name)!; return [s.v0, s.v1]; };
  await MeshoptDecoder.ready;
  const read = async (name: string) => { const b = readFileSync(`assets/destruction/house-collapse/archetypes/${name}/collapse_a.glb`); return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene; };
  const house2 = bandsOf(trim as never, houseUvs(await read('house2'))), barn = bandsOf(trim as never, houseUvs(await read('barn')));
  expect([house2.wallA, house2.wallB].map(String).sort()).toEqual([band('wall_halftimber'), band('wall_plaster')].map(String).sort());
  expect(house2.roof).toEqual(band('roof_clay'));
  expect(barn.wallA).toEqual(band('wall_barn_boards'));
});
