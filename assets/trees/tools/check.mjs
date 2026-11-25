// The strike game's trees (a video game: 1985, Point Alpha): checks every tree against Rendering's brief.
//
//   node assets/trees/tools/check.mjs
//
// Each <variant>.glb: the nodes `near` and `middle`; the materials `bark` (opaque) and `leaves` (alpha-tested at 0.5,
// both sides); near 1,500 to 5,000 triangles, middle 250 to 700 (Rendering, 2026-11-25: the second pass); the wind's `_WIND` (VEC2) on every primitive, its
// values 0 to 1; the trunk's foot at the origin; the tree's height within 15 % of its species'; every texture it names
// present beside it. A variant's own height (its preset's strike.height) is kept instead of the species' when given. Exits 1 on the first broken rule, naming it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { species } = JSON.parse(fs.readFileSync(path.join(root, 'species.json'), 'utf8'));
const NEAR = [1500, 5000], MIDDLE = [250, 700];
let failed = 0;
const fail = (what) => { console.error(`FAIL ${what}`); failed++; };

for (const s of Object.values(species)) {
  for (const v of s.variants) {
    const file = path.join(root, `${v}.glb`);
    if (!fs.existsSync(file)) { fail(`${v}: no ${v}.glb`); continue; }
    const b = fs.readFileSync(file);
    const jsonLen = b.readUInt32LE(12);
    const g = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
    const binStart = 20 + jsonLen + 8;
    const acc = (i) => g.accessors[i];
    const floats = (i) => {
      const a = acc(i), view = g.bufferViews[a.bufferView];
      const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
      return new Float32Array(b.buffer.slice(b.byteOffset + binStart + view.byteOffset, b.byteOffset + binStart + view.byteOffset + a.count * comps * 4));
    };
    const mats = g.materials.map((m) => m.name).sort().join(',');
    if (mats !== 'bark,leaves') fail(`${v}: materials ${mats}, not bark and leaves`);
    const leaves = g.materials.find((m) => m.name === 'leaves');
    if (leaves?.alphaMode !== 'MASK' || leaves.alphaCutoff !== 0.5 || leaves.doubleSided !== true) fail(`${v}: leaves not alpha-tested at 0.5 on both sides`);
    for (const img of g.images ?? []) if (!img.uri || !fs.existsSync(path.join(root, img.uri))) fail(`${v}: texture ${img.uri ?? img.name} missing`);
    const nodes = Object.fromEntries(g.nodes.map((n) => [n.name, n]));
    for (const [level, [lo, hi]] of [['near', NEAR], ['middle', MIDDLE]]) {
      const n = nodes[level];
      if (!n) { fail(`${v}: no node ${level}`); continue; }
      const mesh = g.meshes[n.mesh];
      let tris = 0, top = -Infinity, foot = Infinity;
      for (const p of mesh.primitives) {
        tris += acc(p.indices).count / 3;
        if (p.attributes._WIND === undefined) fail(`${v} ${level}: no _WIND`);
        else {
          const w = floats(p.attributes._WIND);
          for (const x of w) if (!(x >= 0 && x <= 1)) { fail(`${v} ${level}: _WIND outside 0 to 1`); break; }
        }
        const pos = acc(p.attributes.POSITION);
        top = Math.max(top, pos.max[1]);
        if (g.materials[p.material].name === 'bark') foot = Math.min(foot, pos.min[1]);
      }
      if (tris < lo || tris > hi) fail(`${v} ${level}: ${tris} triangles, outside ${lo} to ${hi}`);
      if (Math.abs(foot) > 0.05) fail(`${v} ${level}: the trunk's foot at ${foot.toFixed(2)} m, not on the ground`);
      const want = JSON.parse(fs.readFileSync(path.join(root, 'presets', `${v}.json`), 'utf8')).strike?.height ?? s.height;   // a variant may be a smaller tree
      if (level === 'near' && Math.abs(top - want) > want * 0.15) fail(`${v}: ${top.toFixed(1)} m tall, not about ${want} m`);
      console.log(`${v} ${level}: ${tris} triangles, ${top.toFixed(1)} m`);
    }
  }
}
if (failed) { console.error(`${failed} broken`); process.exit(1); }
console.log('the trees keep the brief');
