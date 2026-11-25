// The strike game's trees (a video game: 1985, Point Alpha): one tree, generated headless with ez-tree (MIT) and
// written as a glTF binary. Made again with assets/trees/README.md.
//
//   node assets/trees/tools/generate.mjs <preset.json> <textures dir> <species> <out.glb>
//
// One skeleton, two levels (Rendering's brief, 2026-11-25):
// - `near`: ez-tree's branches (uvs by length, the bark tiled in metres; the smallest twigs left to the leaf clusters
//   when `nearBarkLevels` says), its leaves replaced by cards cut to the leaf atlas's slots, a few dead branches on a
//   conifer's bare trunk;
// - `middle`: the trunk with fewer rings and sides, and one in every `midEvery` of the near cards made `midScale` times
//   larger about its outer edge, so the crown keeps the near one's places, angles, shading and rim.
// Two materials, `bark` and `leaves` (alpha-tested, both sides). Leaf normals `normalBend` (0.85) the normal of an
// ellipsoid fitted to the crown and the rest the card's, so the crown lights as one rounded mass; the leaf material
// must use them as given on both faces (no flip on the back face). `_CROWN` (VEC4) on the leaves: the crown
// ellipsoid's centre (x, y, z) and the vertex's depth in it (0 on the surface, 1 the core), for wrap lighting and
// darker inner cards. The wind's weights in a custom attribute `_WIND` (VEC2; three's
// loader names it `_wind`): x the weight, (the larger of height over the tree's and distance from the trunk over the
// crown's) squared; y a phase per branch, a smaller branch taking its parent's plus a little, a leaf its branch's.
// (Not the vertex colour: glTF multiplies the base colour by it, which would tint every tree.) Metres, +Y up, the
// pivot at the trunk's foot on the ground.
import fs from 'node:fs';
import path from 'node:path';

// ez-tree loads its own textures when imported, through the browser's image loader: give it an image that never loads
// (its textures are not used here).
globalThis.document = {
  createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(_) {}, style: {} }),
};
const { Tree } = await import('@dgreenheck/ez-tree');

const [presetPath, texDir, prefix, outPath] = process.argv.slice(2);
const preset = JSON.parse(fs.readFileSync(presetPath, 'utf8'));
const slots = JSON.parse(fs.readFileSync(path.join(texDir, `${prefix}_leaves_slots.json`), 'utf8')).slots;
const tune = preset.strike ?? {};                 // our own settings beside ez-tree's

// ---- the skeleton, recorded as ez-tree grows it
class Recorder extends Tree {
  constructor() { super(); this.rec = []; this.leafOwner = []; }
  generateBranch(branch) {
    const before = this.branchQueue.length;
    const id = this.rec.length;
    this.rec.push({ level: branch.level, parent: branch._parent ?? -1, vStart: this.branches.verts.length / 3,
      sections: branch.sectionCount, segments: branch.segmentCount });
    this.current = id;
    super.generateBranch(branch);
    for (const b of this.branchQueue.slice(before)) b._parent = id;
  }
  generateLeaf(origin, orientation) {
    const n = this.leaves.verts.length;
    super.generateLeaf(origin, orientation);
    for (let k = n; k < this.leaves.verts.length; k += 12) this.leafOwner.push(this.current);
  }
}
const tree = new Recorder();
tree.options.copy(preset);
tree.options.leaves.billboard = 'single';         // one quad a leaf from ez-tree; our cards replace it
tree.generate();
const B = tree.branches, L = tree.leaves;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vert = (arr, i) => [arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]];

// each branch's rings: centre and radius
for (const r of tree.rec) {
  r.rings = [];
  const n = r.segments + 1;
  for (let i = 0; i <= r.sections; i++) {
    let c = [0, 0, 0];
    for (let j = 0; j < r.segments; j++) c = add(c, vert(B.verts, r.vStart + i * n + j));
    c = mul(c, 1 / r.segments);
    r.rings.push({ c, rad: len(sub(vert(B.verts, r.vStart + i * n), c)) });
  }
}
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// a branch's phase: a limb's its own, a smaller branch its parent's plus a little (a limb sways as one); the trunk 0
const phaseOf = (id) => {
  if (id < 0) return 0;
  const r = tree.rec[id];
  if (r.level === 0) return 0;
  if (r.level === 1) return hash(id);
  return (phaseOf(r.parent) + 0.08 * (hash(id) - 0.5) + 1) % 1;
};

// heights and the crown's reach, for the wind weight
let H = 0, reach = 0;
for (let i = 0; i < B.verts.length / 3; i++) { const p = vert(B.verts, i); H = Math.max(H, p[1]); reach = Math.max(reach, Math.hypot(p[0], p[2])); }
for (let i = 0; i < L.verts.length / 3; i++) { const p = vert(L.verts, i); H = Math.max(H, p[1]); reach = Math.max(reach, Math.hypot(p[0], p[2])); }
// Rendering's rule: the larger of height over the tree's and distance from the trunk over the crown's, squared
const wind = (p) => Math.min(1, Math.max(p[1] / H, Math.hypot(p[0], p[2]) / reach) ** 2);

// ---- mesh builders
const mesh = () => ({ pos: [], nrm: [], uv: [], col: [], idx: [] });
const vtx = (m, p, n, uv, phase) => {
  m.pos.push(...p); m.nrm.push(...n); m.uv.push(...uv); m.col.push(wind(p), phase);
  if (m.crown) m.crown.push(0, CROWN_MID, 0, depthOf(p));
  return m.pos.length / 3 - 1;
};
// a point's place in the crown's ellipsoid: its outward normal there, and its depth (0 on the surface, 1 the core)
const ell = (p) => [p[0] / CROWN_R[0], (p[1] - CROWN_MID) / CROWN_R[1], p[2] / CROWN_R[2]];
const depthOf = (p) => Math.max(0, Math.min(1, 1 - len(ell(p))));
const crownNormal = (p) => { const e = ell(p); return norm([e[0] / CROWN_R[0], e[1] / CROWN_R[1], e[2] / CROWN_R[2]]); };
const BARK_TILE = tune.barkTileMetres ?? 1.2;
let CROWN_MID = H * 0.55;                         // the crown's middle height, set from the leaves below
let CROWN_R = [reach, H * 0.3, reach];            // its ellipsoid's radii, set from the leaves below

// a branch as a tube through some of its rings, `sides` around
function tube(m, r, ringIdx, sides, phase) {
  const base = m.pos.length / 3;
  const around = Math.max(1, Math.round((2 * Math.PI * r.rings[0].rad) / BARK_TILE));
  let v = 0;
  ringIdx.forEach((ri, k) => {
    if (k) v += len(sub(r.rings[ri].c, r.rings[ringIdx[k - 1]].c)) / BARK_TILE;
    const ring = r.rings[ri];
    const next = r.rings[ringIdx[Math.min(k + 1, ringIdx.length - 1)]], prev = r.rings[ringIdx[Math.max(k - 1, 0)]];
    const axis = norm(sub(next.c, prev.c));
    const ref = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e1 = norm(cross(axis, ref)), e2 = cross(axis, e1);
    for (let j = 0; j <= sides; j++) {
      const a = (2 * Math.PI * j) / sides;
      const d = add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a)));
      vtx(m, add(ring.c, mul(d, Math.max(ring.rad, 0.002))), d, [(j / sides) * around, v], phase);
    }
  });
  const N = sides + 1;
  for (let k = 0; k < ringIdx.length - 1; k++)
    for (let j = 0; j < sides; j++) {
      const a = base + k * N + j, b = a + 1, c = a + N, d = c + 1;
      m.idx.push(a, b, c, b, d, c);
    }
}

// a leaf card: from base `b` along `up` for its length, `side` across; its uv a slot of the atlas; normals bent out
function card(m, b, up, side, slot, phase, bend) {
  const L_ = len(up), W = L_ * slot.aspect;
  const s = mul(norm(side), W / 2);
  const face = norm(cross(side, up));
  // glTF counts v from the image's top: the slots' v (from the bottom) turned over
  const corners = [[sub(b, s), [slot.u0, 1 - slot.v0]], [add(b, s), [slot.u1, 1 - slot.v0]], [add(add(b, s), up), [slot.u1, 1 - slot.v1]], [add(sub(b, s), up), [slot.u0, 1 - slot.v1]]];
  const base = m.pos.length / 3;
  for (const [p, uv] of corners) {
    const out = crownNormal(p);                                     // the crown ellipsoid's normal there
    const f = face[0] * out[0] + face[1] * out[1] + face[2] * out[2] < 0 ? mul(face, -1) : face;
    vtx(m, p, norm(add(mul(f, 1 - bend), mul(out, bend))), uv, phase);
  }
  m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

{
  // the crown's ellipsoid: its middle half way up the leaves, its radii their 95th percentile out and up
  let lo = Infinity, hi = -Infinity; for (let i = 1; i < L.verts.length; i += 3) { lo = Math.min(lo, L.verts[i]); hi = Math.max(hi, L.verts[i]); }
  CROWN_MID = (lo + hi) / 2;
  const rs = [], ys = [];
  for (let i = 0; i < L.verts.length; i += 3) { rs.push(Math.hypot(L.verts[i], L.verts[i + 2])); ys.push(Math.abs(L.verts[i + 1] - CROWN_MID)); }
  const q = (a) => a.sort((x, y) => x - y)[Math.floor(a.length * 0.95)] || 1;
  const rx = q(rs), ry = q(ys); CROWN_R = [rx, ry, rx];
}
// ---- near
const nearBark = mesh(), nearLeaves = mesh(); nearLeaves.crown = [];
const rng = (() => { let s = (preset.seed ?? 1) * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); })();
// the trunk's foot flared (its first ring wider), as a spruce's roots spread
if (tune.flare) { tree.rec[0].rings[0].rad *= tune.flare; tree.rec[0].rings[1].rad *= 1 + (tune.flare - 1) * 0.35; }
for (const [id, r] of tree.rec.entries()) {
  if (r.level > (tune.nearBarkLevels ?? 9)) continue;
  const all = r.rings.map((_, i) => i);
  tube(nearBark, r, all, r.segments, phaseOf(id));
}
// dead branches on the bare lower trunk: thin, short, bare, drooping, a few sides each
if (tune.deadBranches) {
  const t0 = tree.rec[0], top = (tree.options.branch.start[1] ?? 0.2) * (t0.rings.length - 1);
  for (let k = 0; k < tune.deadBranches; k++) {
    const f = 0.12 + 0.88 * rng(), ri = f * top, i0 = Math.floor(ri), a = ri - i0;
    const ring = t0.rings[i0], ring1 = t0.rings[Math.min(i0 + 1, t0.rings.length - 1)];
    const c = add(mul(ring.c, 1 - a), mul(ring1.c, a)), rad = ring.rad * (1 - a) + ring1.rad * a;
    const az = rng() * 2 * Math.PI, dip = 0.15 + 0.35 * rng(), Lb = 0.8 + 1.8 * rng();
    const o = add(c, mul([Math.cos(az), 0, Math.sin(az)], rad * 0.8));
    // its tip kept at least 0.3 m over the ground: a low branch droops less
    const dy = Math.min(dip, Math.max(0, (o[1] - 0.3) / Lb));
    const dir = norm([Math.cos(az), -dy, Math.sin(az)]);
    const twig = { rings: [{ c: o, rad: 0.035 }, { c: add(o, mul(dir, Lb * 0.5)), rad: 0.02 }, { c: add(o, mul(dir, Lb)), rad: 0.004 }] };
    tube(nearBark, twig, [0, 1, 2], 3, 0);
  }
}
// the leaves' cards, gathered first so a crown can choose which to keep
const cards = [];
for (let q = 0; q < L.verts.length / 12; q++) {
  const v0 = vert(L.verts, 4 * q), v1 = vert(L.verts, 4 * q + 1), v2 = vert(L.verts, 4 * q + 2);
  const b = mul(add(v1, v2), 0.5);
  let up = mul(sub(v0, v1), tune.cardLength ?? 1), side = sub(v2, v1);
  if (tune.tipTaper) {                              // a conifer's top: the cards shrink toward the tip, so it ends in a point
    const f = Math.min(1, Math.max(0.3, (H - b[1]) / (H * tune.tipTaper)));
    up = mul(up, f); side = mul(side, f);
  }
  cards.push({ b, up, side, slot: slots[Math.floor(rng() * slots.length)], ph: (phaseOf(tree.leafOwner[q]) + 0.04 * (rng() - 0.5) + 1) % 1 });
}
let keep = cards;
if (tune.shellKeep) {
  // a broadleaf crown's outer shell and top, which the camera above sees: the cards farthest out on the crown's
  // ellipsoid (its top weighted), the inner ones dropped
  let lo = Infinity, hi = -Infinity, rx = 0;
  for (const c of cards) { lo = Math.min(lo, c.b[1]); hi = Math.max(hi, c.b[1]); rx = Math.max(rx, Math.hypot(c.b[0], c.b[2])); }
  const cy = (lo + hi) / 2, ry = (hi - lo) / 2 || 1;
  const score = (c) => { const y = (c.b[1] - cy) / ry; return Math.hypot(c.b[0] / rx, c.b[2] / rx, y) + (tune.topWeight ?? 0.3) * Math.max(0, y); };
  keep = [...cards].sort((x, y) => score(y) - score(x)).slice(0, Math.round(cards.length * tune.shellKeep));
}
for (const c of keep) {
  card(nearLeaves, c.b, c.up, c.side, c.slot, c.ph, tune.normalBend ?? 0.7);
  if (tune.crossCards) card(nearLeaves, c.b, c.up, mul(norm(cross(c.up, c.side)), len(c.side)), c.slot, c.ph, tune.normalBend ?? 0.7);
}
// a conifer's leader: a few upright cards round the trunk's top, crossed
if (tune.leader) {
  const top = tree.rec[0].rings[tree.rec[0].rings.length - 1].c;
  const slot = slots.reduce((a, s) => (s.aspect < a.aspect ? s : a));   // the narrowest spray
  for (let k = 0; k < 3; k++) {
    const az = (k * Math.PI) / 3;
    card(nearLeaves, sub(top, [0, tune.leader * 0.75, 0]), [0, tune.leader, 0], [Math.cos(az), 0, Math.sin(az)], slot, 0, tune.normalBend ?? 0.7);
  }
}

// ---- middle: the trunk with fewer rings and sides; one card along each main limb's leaves
const midBark = mesh(), midLeaves = mesh(); midLeaves.crown = [];
const trunk = tree.rec[0];
const step = Math.max(1, Math.round(trunk.sections / (tune.midTrunkRings ?? 3)));
const tr = []; for (let i = 0; i < trunk.sections; i += step) tr.push(i); tr.push(trunk.sections);
tube(midBark, trunk, tr, tune.midTrunkSides ?? 5, 0);
// the middle's leaves, by one of two methods (tune.midMode):
// - "subset" (the default): one in every `midEvery` of the near cards, each made `midScale` times larger about its
//   outer end, so the crown keeps the near one's places, angles and shading and its rim stays where it was;
// - "fins": rings of cards fitted to the near crown's profile (below).
const midMode = tune.midMode ?? 'subset';
if (midMode === 'subset') {
  const every = tune.midEvery ?? 6, k = tune.midScale ?? 1.9, nl = nearLeaves;
  const cards = nl.idx.length / 6;
  for (let c = 0; c < cards; c += every) {
    const v = nl.idx[6 * c];                              // the card's four corners are v..v+3 (written in order)
    const P = [0, 1, 2, 3].map((i) => [nl.pos[3 * (v + i)], nl.pos[3 * (v + i) + 1], nl.pos[3 * (v + i) + 2]]);
    const outer = mul(add(P[2], P[3]), 0.5);              // the card's tip edge: kept in place
    // a conifer's top: the enlarged cards shrink toward the tip, so the middle level keeps the pointed top that
    // reads as forest from above
    const kk = tune.tipTaper ? 1 + (k - 1) * Math.min(1, Math.max(0, (H - outer[1]) / (H * tune.tipTaper * 1.6))) : k;
    const base = midLeaves.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      const p = add(outer, mul(sub(P[i], outer), kk));
      midLeaves.pos.push(...p);
      midLeaves.nrm.push(nl.nrm[3 * (v + i)], nl.nrm[3 * (v + i) + 1], nl.nrm[3 * (v + i) + 2]);
      midLeaves.uv.push(nl.uv[2 * (v + i)], nl.uv[2 * (v + i) + 1]);
      midLeaves.col.push(wind(p), nl.col[2 * (v + i) + 1]);
      midLeaves.crown.push(0, CROWN_MID, 0, depthOf(p));
    }
    midLeaves.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  if (tune.leader) {                                      // the leader's cards, as they are: the top's last point
    for (let c = cards - 3; c < cards; c++) {
      const v = nl.idx[6 * c], base = midLeaves.pos.length / 3;
      for (let i = 0; i < 4; i++) {
        midLeaves.pos.push(nl.pos[3 * (v + i)], nl.pos[3 * (v + i) + 1], nl.pos[3 * (v + i) + 2]);
        midLeaves.nrm.push(nl.nrm[3 * (v + i)], nl.nrm[3 * (v + i) + 1], nl.nrm[3 * (v + i) + 2]);
        midLeaves.uv.push(nl.uv[2 * (v + i)], nl.uv[2 * (v + i) + 1]);
        midLeaves.col.push(nl.col[2 * (v + i)], nl.col[2 * (v + i) + 1]);
        midLeaves.crown.push(...nl.crown.slice(4 * (v + i), 4 * (v + i) + 4));
      }
      midLeaves.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
}
// the near crown's profile: its radius at each height (the 85th percentile of the near cards' corners in each band)
const BANDS = tune.midBands ?? 14, FINS = tune.midFins ?? 10;
const nearPts = []; for (let i = 0; i < nearLeaves.pos.length; i += 3) nearPts.push([nearLeaves.pos[i], nearLeaves.pos[i + 1], nearLeaves.pos[i + 2]]);
let lo = Infinity, hi = -Infinity; for (const p of nearPts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
const band = (hi - lo) / BANDS, prof = [];
for (let k = 0; k < BANDS; k++) {
  const rs = nearPts.filter((p) => p[1] >= lo + k * band && p[1] < lo + (k + 1) * band).map((p) => Math.hypot(p[0], p[2])).sort((x, y) => x - y);
  prof.push(rs.length ? rs[Math.floor(rs.length * (tune.midPercentile ?? 0.85))] : 0);
}
// a ring of fins in each band: cards from the trunk out to the profile's radius, drooping as the limbs do, as tall
// as the band and a half; turned by a golden angle from band to band
const droop = Math.tan((((tree.options.branch.angle[1] ?? 100) - 90) * Math.PI) / 180);
for (let k = 0; k < (midMode === 'fins' ? BANDS : 0); k++) {
  const r = prof[k]; if (r < 0.2) continue;
  const y = lo + (k + 0.5) * band;
  for (let f = 0; f < FINS; f++) {
    const az = 2 * Math.PI * (f / FINS + k * 0.381966);
    const out = [Math.cos(az), -droop, Math.sin(az)];
    const back = 0.2;                                  // start a fifth back across the trunk: the sprays' thin stems overlap there
    const up = mul(norm(out), r * Math.hypot(1, droop) * (1 + back));
    const side = [0, 1, 0];
    const slot = slots[(k + f) % slots.length];
    const limbPhase = (((k * FINS + f) * 0.6180339887) % 1);
    card(midLeaves, sub([0, y + band * 0.1, 0], mul(up, back / (1 + back))), up, side, { ...slot, aspect: Math.min(1.5, (band * (tune.midFinHeight ?? 1.6)) / (r * Math.hypot(1, droop))) }, limbPhase, tune.midNormalBend ?? tune.normalBend ?? 0.7);
  }
}

// ---- the glTF binary
const chunks = []; let offset = 0;
const views = [], accessors = [];
function addView(buf, target) {
  const pad = (4 - (buf.length % 4)) % 4;
  views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
  chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad;
  return views.length - 1;
}
function addAccessor(arr, type, comps, kind, target, extra = {}) {
  const T = kind === 5126 ? Float32Array : kind === 5125 ? Uint32Array : Uint16Array;
  const typed = new T(arr);
  const view = addView(Buffer.from(typed.buffer), target);
  const acc = { bufferView: view, componentType: kind, count: arr.length / comps, type, ...extra };
  if (type === 'VEC3' && extra.minmax) {
    delete acc.minmax;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], arr[i + k]); mx[k] = Math.max(mx[k], arr[i + k]); }
    acc.min = mn; acc.max = mx;
  }
  accessors.push(acc); return accessors.length - 1;
}
function primitive(m, material) {
  const big = m.pos.length / 3 > 65535;
  return {
    attributes: {
      POSITION: addAccessor(m.pos, 'VEC3', 3, 5126, 34962, { minmax: true }),
      NORMAL: addAccessor(m.nrm, 'VEC3', 3, 5126, 34962),
      TEXCOORD_0: addAccessor(m.uv, 'VEC2', 2, 5126, 34962),
      _WIND: addAccessor(m.col, 'VEC2', 2, 5126, 34962),
      ...(m.crown && m.crown.length ? { _CROWN: addAccessor(m.crown, 'VEC4', 4, 5126, 34962) } : {}),
    },
    indices: addAccessor(m.idx, 'SCALAR', 1, big ? 5125 : 5123, 34963),
    material,
  };
}
const images = [], textures = [];
// the textures stay files beside the trees (assets/trees/textures/), shared by a species' variants; the GLB names them
// by a path relative to itself, which three's loader resolves
const TEX_URI = process.env.TEX_URI ?? 'textures/';
function addImage(file) {
  if (!fs.existsSync(path.join(texDir, file))) throw new Error(`no texture ${file} in ${texDir}`);
  images.push({ uri: TEX_URI + file, name: file });
  textures.push({ source: images.length - 1, sampler: 0 });
  return textures.length - 1;
}
const meshes = [
  { name: 'near', primitives: [primitive(nearBark, 0), primitive(nearLeaves, 1)] },
  { name: 'middle', primitives: [primitive(midBark, 0), primitive(midLeaves, 1)] },
];
const materials = [
  { name: 'bark', pbrMetallicRoughness: { baseColorTexture: { index: addImage(`${prefix}_bark_albedo.jpg`) }, metallicFactor: 0, roughnessFactor: 0.9 },
    normalTexture: { index: addImage(`${prefix}_bark_normal.jpg`) } },
  { name: 'leaves', pbrMetallicRoughness: { baseColorTexture: { index: addImage(`${prefix}_leaves_albedo.png`) }, metallicFactor: 0, roughnessFactor: 1,
    metallicRoughnessTexture: { index: addImage(`${prefix}_leaves_orm.jpg`) } },
    normalTexture: { index: addImage(`${prefix}_leaves_normal.jpg`) }, alphaMode: 'MASK', alphaCutoff: 0.5, doubleSided: true },
];
const tris = (m) => m.idx.length / 3;
const info = {
  near: tris(nearBark) + tris(nearLeaves), middle: tris(midBark) + tris(midLeaves), height: +H.toFixed(2), reach: +reach.toFixed(2),
  crown: { centreY: +CROWN_MID.toFixed(2), radii: CROWN_R.map((v) => +v.toFixed(2)) },
  nearBark: tris(nearBark), nearLeaves: tris(nearLeaves), midBark: tris(midBark), midLeaves: tris(midLeaves),
};
const gltf = {
  asset: { version: '2.0', generator: 'strikedefendergame assets/trees/tools/generate.mjs (ez-tree 1.1.0, MIT)' },
  scene: 0, scenes: [{ nodes: [0, 1] }],
  nodes: [{ name: 'near', mesh: 0, extras: info }, { name: 'middle', mesh: 1, extras: info }],
  meshes, materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  accessors, bufferViews: views, buffers: [{ byteLength: offset }],
};
let json = Buffer.from(JSON.stringify(gltf)); json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const bin = Buffer.concat(chunks);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(outPath, Buffer.concat([head, jh, json, bh, bin]));
console.log(path.basename(outPath), JSON.stringify(info));
