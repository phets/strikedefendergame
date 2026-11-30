/**
 * One aircraft packed alone (a video game asset's check; 3D Models): the model with its textures at a given texel
 * count and its smoke points, to packed/aircraft/<id>.glb or another file, without packing the rest.
 *
 *   node tools/bake/packOne.ts <id> [texels, 1024] [out .glb]
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { packModel } from './pack.ts';

/** The models' smoke points (assets/attach.json), as the full pack carries them. */
const SMOKE: Readonly<Record<string, { smoke: [number, number, number][] }>> = JSON.parse(readFileSync('assets/attach.json', 'utf8')).models;

const [id, texels = '1024', out] = process.argv.slice(2);
if (!id) throw new Error('packOne: node tools/bake/packOne.ts <id> [texels] [out .glb]');
await packModel([`assets/aircraft/${id}/${id}.glb`], out ?? `packed/aircraft/${id}.glb`, 'etc1s', Number(texels), SMOKE[id]?.smoke);
console.log(`packOne: ${out ?? `packed/aircraft/${id}.glb`} at ${texels}`);
