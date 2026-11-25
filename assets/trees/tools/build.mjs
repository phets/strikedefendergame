// The strike game's trees (a video game: 1985, Point Alpha): makes every species' textures and every variant's GLB
// again, from species.json and the presets.
//
//   CC0_DIR=<folder of the unzipped ambientCG sets> node assets/trees/tools/build.mjs [species ...]
//
// CC0_DIR holds each set unzipped in a folder named for it, as ambientCG ships it (LeafSet019_2K-PNG/...). The textures
// are written to assets/trees/textures/, the trees to assets/trees/<variant>.glb. Python 3 with Pillow and numpy
// makes the textures; Node and ez-tree (a dev dependency) the trees.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const cc0 = process.env.CC0_DIR;
if (!cc0) throw new Error('CC0_DIR: the folder of the unzipped ambientCG sets (see README.md)');
const { species } = JSON.parse(fs.readFileSync(path.join(root, 'species.json'), 'utf8'));
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(species);
const tex = path.join(root, 'textures');
fs.mkdirSync(tex, { recursive: true });
const python = process.env.PYTHON ?? 'python';
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });

for (const name of want) {
  const s = species[name];
  if (!s) throw new Error(`no species ${name}`);
  const leaves = path.join(cc0, `${s.leaves.id}_${s.leaves.res}`), bark = path.join(cc0, `${s.bark.id}_${s.bark.res}`);
  const rgb = (c) => c.join(',');
  if (s.textures === 'conifer') {
    run(python, [path.join(here, 'textures_conifer.py'), leaves, s.leaves.id, bark, s.bark.id, tex, name, s.leaves.stem,
      rgb(s.leaves.colour), rgb(s.bark.colour)], { SPLIT: String(s.leaves.split), TIP: rgb(s.leaves.tip) });
  } else {
    run(python, [path.join(here, 'textures_broadleaf.py'), leaves, bark, tex, name, rgb(s.leaves.colour), rgb(s.leaves.tip),
      rgb(s.bark.colour), String(s.leaves.perTwig)], { LEAF_PX: String(s.leaves.leafSize) });
  }
  for (const v of s.variants) {
    run(process.execPath, [path.join(here, 'generate.mjs'), path.join(root, 'presets', `${v}.json`), tex, name, path.join(root, `${v}.glb`)]);
  }
}
