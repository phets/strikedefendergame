/**
 * The rubble kit taken out of a house collapse's bake (in the strike video game; 3D Models' round 2b on
 * proto/house-collapse, assets/proto/house-collapse/collapse_a.glb): its three shared rubble shapes, a roof tile, two
 * wall pieces and a rafter, each brought back from the skinned mesh to its own bone's frame (the joint's inverse bind
 * matrix), centred, as one mesh each in a plain glTF: the pieces a fallen landmark's ruin is heaped from
 * (src/render/destruction/landmarkRuin.ts).
 *
 *   node tools/bake/rubbleKit.mjs <collapse_a.glb> <out rubble_kit.glb>
 *
 * @module
 */
import { Document, NodeIO } from '@gltf-transform/core';

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error('rubbleKit: node tools/bake/rubbleKit.mjs <collapse_a.glb> <out .glb>');
/** The pieces kept: the kit's name and how its bone is named in the bake. */
const WANTED = [['rubble_0', /^rubble_00$/], ['rubble_1', /^rubble_01$/], ['rubble_2', /^rubble_02$/], ['tile', /^tile_n/], ['wall_0', /^chunk_05b$/], ['wall_1', /^chunk_12c$/], ['beam', /^rafter_0$/]];

const io = new NodeIO(), doc = await io.read(from), root = doc.getRoot(), skin = root.listSkins()[0];
const joints = skin.listJoints().map(n => n.getName()), ibm = skin.getInverseBindMatrices();
const out = new Document(), buffer = out.createBuffer(), scene = out.createScene('rubble_kit');
/** Matrix m (column-major) on (x, y, z, w). */
const apply = (m, x, y, z, w) => [0, 1, 2].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r] * w);
for (const [name, pattern] of WANTED) {
  const bone = joints.findIndex(n => pattern.test(n));
  if (bone < 0) throw new Error(`rubbleKit: no bone matches ${pattern}`);
  const m = Array.from({ length: 16 }, (_, k) => ibm.getArray()[16 * bone + k]), pos = [], nrm = [], uvs = [];
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const p = prim.getAttribute('POSITION'), n = prim.getAttribute('NORMAL'), t = prim.getAttribute('TEXCOORD_0'), jt = prim.getAttribute('JOINTS_0'), ix = prim.getIndices(), e = [];
    const count = ix ? ix.getCount() : p.getCount(), at = k => (ix ? ix.getScalar(k) : k);
    for (let k = 0; k < count; k += 3) {
      if (jt.getElement(at(k), e)[0] !== bone) continue;
      for (let v = 0; v < 3; v++) {
        const i = at(k + v), q = p.getElement(i, []), c = n.getElement(i, []), u = t ? t.getElement(i, []) : [0, 0];
        pos.push(...apply(m, q[0], q[1], q[2], 1)); nrm.push(...apply(m, c[0], c[1], c[2], 0)); uvs.push(u[0], u[1]);
      }
    }
  }
  if (!pos.length) throw new Error(`rubbleKit: ${name} has no faces`);
  // Centred on its box; its normals made unit again.
  const lo = [0, 1, 2].map(a => Math.min(...pos.filter((_, k) => k % 3 === a))), hi = [0, 1, 2].map(a => Math.max(...pos.filter((_, k) => k % 3 === a)));
  for (let k = 0; k < pos.length; k++) pos[k] -= (lo[k % 3] + hi[k % 3]) / 2;
  for (let k = 0; k < nrm.length; k += 3) { const l = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1; nrm[k] /= l; nrm[k + 1] /= l; nrm[k + 2] /= l; }
  const acc = (type, a) => out.createAccessor().setType(type).setArray(new Float32Array(a)).setBuffer(buffer);
  const prim = out.createPrimitive().setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', nrm)).setAttribute('TEXCOORD_0', acc('VEC2', uvs));
  scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)));
  console.log(`rubbleKit: ${name} ${pos.length / 9} triangles, ${hi.map((h, a) => (h - lo[a]).toFixed(2)).join(' × ')} m`);
}
await io.write(to, out);
