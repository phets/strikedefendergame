/**
 * The collapse bakes' far level of detail (the strike video game; Rendering's request: a block-levelling blow drew
 * every house's every piece at full detail): from a baked `collapse_<v>.glb`, a `collapse_<v>_far.glb` beside it with
 * about a quarter of the triangles and of the bones, the same layout (one skinned mesh, materials `house` and `core`,
 * one clip `collapse`) and the same pile, as it is the same motion:
 *
 * - **Rubble fewer:** the contents' pieces (`rubble_*`) kept only the largest quarter, by their size.
 * - **Cells merged:** neighbouring pieces whose motion stays within TOL of each other's over the whole fall become one
 *   piece on the bigger one's bone (the tolerance raised in steps until the bones are a quarter); the others' bones
 *   and keys dropped.
 * - **Inner faces dropped:** a merged piece's faces that lie back to back with another of its faces (two cells' common
 *   cut) go.
 * - **Simplified:** what is left welded and simplified (meshoptimizer) to the quarter of the triangles.
 *
 *     node assets/destruction/house-collapse/tools/far_lod.mjs <collapse_x.glb> [more ...]
 *
 * Writes `<name>_far.glb` (uncompressed: `npx gltf-transform meshopt` it after, as the full bakes) and prints its
 * pieces, bones and triangles against the source's.
 *
 * @module
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, normals, prune, resample, simplify, unweld, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const QUARTER = Number(process.env.SHARE ?? 0.25);
const TOLS = [0.25, 0.5, 0.8, 1.2, 1.8, 2.6, 4.0].filter(t => t <= Number(process.env.MAXTOL ?? 4));                     // metres, the steps the motion's match is raised by

/** A joint's rigid motion at time `t`: its keyed translation and rotation (linear, the bake's), as [x,y,z] and quat. */
function poseAt(ch, node, t) {
  const at = (s, n, fallback) => {
    if (!s) return fallback;
    const ts = s.getInput().getArray(), vs = s.getOutput().getArray();
    let i = 0;
    while (i < ts.length - 2 && ts[i + 1] < t) i++;
    const u = ts.length < 2 ? 0 : Math.min(1, Math.max(0, (t - ts[i]) / (ts[i + 1] - ts[i] || 1)));
    const a = Array.from(vs.slice(i * n, i * n + n)), b = Array.from(vs.slice((i + 1) * n, (i + 1) * n + n));
    if (!b.length) return a;
    if (n === 4 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) b.forEach((v, k) => { b[k] = -v; });
    const r = a.map((v, k) => v + (b[k] - v) * u);
    if (n === 4) { const l = Math.hypot(...r); return r.map(v => v / l); }
    return r;
  };
  return [at(ch.translation, 3, node.getTranslation()), at(ch.rotation, 4, node.getRotation())];
}

/** Point `p` moved by pose [t, q] after the inverse bind matrix `ib` (column-major). */
function moved([tr, q], ib, p) {
  const x = ib[0] * p[0] + ib[4] * p[1] + ib[8] * p[2] + ib[12], y = ib[1] * p[0] + ib[5] * p[1] + ib[9] * p[2] + ib[13],
    z = ib[2] * p[0] + ib[6] * p[1] + ib[10] * p[2] + ib[14];
  const [qx, qy, qz, qw] = q;
  const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
  return [ix * qw + iw * -qx + iy * -qz - iz * -qy + tr[0], iy * qw + iw * -qy + iz * -qx - ix * -qz + tr[1], iz * qw + iw * -qz + ix * -qy - iy * -qx + tr[2]];
}

for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  const root = doc.getRoot(), skin = root.listSkins()[0], joints = skin.listJoints(), anim = root.listAnimations()[0];
  const ibmAll = skin.getInverseBindMatrices().getArray();
  const ibm = joints.map((_, j) => ibmAll.slice(j * 16, j * 16 + 16));
  const chans = joints.map(() => ({}));
  for (const c of anim.listChannels()) chans[joints.indexOf(c.getTargetNode())][c.getTargetPath()] = c.getSampler();
  const times = [...new Set(anim.listSamplers().flatMap(s => Array.from(s.getInput().getArray())))].sort((a, b) => a - b);
  const poses = joints.map((n, j) => times.map(t => poseAt(chans[j], n, t)));
  const prims = root.listMeshes()[0].listPrimitives();
  // the bake is quantized (meshopt's KHR_mesh_quantization: the positions in a unit box, the inverse bind matrices
  // carrying the scale back): the positions put back in metres, the matrices undone to match
  {
    const [tr, q] = poses[0][0], s0 = ibm[0];
    const u = moved([tr, q], s0, [0, 0, 0]), e = moved([tr, q], s0, [1, 0, 0]);
    const s = Math.hypot(e[0] - u[0], e[1] - u[1], e[2] - u[2]);
    for (const p of prims) {
      const a = p.getAttribute('POSITION'), out = new Float32Array(a.getCount() * 3);
      for (let v = 0; v < a.getCount(); v++) { const P = a.getElement(v, []); for (let k = 0; k < 3; k++) out[v * 3 + k] = P[k] * s + u[k]; }
      p.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(out).setBuffer(a.getBuffer()));
    }
    // IBM' = IBM x S^-1, S = scale s then move by u (S^-1 p = (p - u) / s)
    for (const m of ibm) {
      const c = [0, 1, 2].map(r => m[r] * u[0] + m[4 + r] * u[1] + m[8 + r] * u[2]);
      for (let k = 0; k < 12; k++) m[k] /= s;
      for (let r = 0; r < 3; r++) m[12 + r] = (m[12 + r] * s - c[r]) / s * 1;
    }
  }
  // each piece's rest box, its triangles (prim, a, b, c) and its kind
  const piece = joints.map(n => ({ name: n.getName(), lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], tris: [] }));
  for (const [pi, p] of prims.entries()) {
    const pos = p.getAttribute('POSITION'), jt = p.getAttribute('JOINTS_0'), idx = p.getIndices().getArray();
    for (let v = 0; v < pos.getCount(); v++) {
      const P = pos.getElement(v, []), J = piece[jt.getElement(v, [])[0]];
      for (let k = 0; k < 3; k++) { J.lo[k] = Math.min(J.lo[k], P[k]); J.hi[k] = Math.max(J.hi[k], P[k]); }
    }
    for (let i = 0; i < idx.length; i += 3) piece[jt.getElement(idx[i], [])[0]].tris.push([pi, idx[i], idx[i + 1], idx[i + 2]]);
  }
  const size = q => (q.hi[0] - q.lo[0]) * (q.hi[1] - q.lo[1]) * (q.hi[2] - q.lo[2]);
  const corners = q => [0, 1, 2, 3, 4, 5, 6, 7].map(b => [b & 1 ? q.hi[0] : q.lo[0], b & 2 ? q.hi[1] : q.lo[1], b & 4 ? q.hi[2] : q.lo[2]]);
  // the rubble fewer: the largest quarter kept
  const rubble = piece.map((q, j) => [size(q), j]).filter(([, j]) => piece[j].name.startsWith('rubble')).sort((a, b) => b[0] - a[0]);
  const dropped = new Set(rubble.slice(Math.ceil(rubble.length * QUARTER)).map(([, j]) => j));
  const alive = piece.map((_, j) => j).filter(j => !dropped.has(j));
  // the cells merged: a piece's corners carried by another's motion stay within `tol` of its own over the whole fall
  // (the pile, the last frame, held tighter: within PILE of the tolerance; in the fall the whole tolerance)
  const PILE = Number(process.env.PILE ?? 0.5), last = times.length - 1;
  const gap = (a, b) => Math.max(...corners(piece[a]).map(c => Math.max(...times.map((_, t) => {
    const u = moved(poses[a][t], ibm[a], c), w = moved(poses[b][t], ibm[b], c);
    return Math.hypot(u[0] - w[0], u[1] - w[1], u[2] - w[2]) / (t === last ? PILE : 1);
  }))));
  const near = (a, b) => [0, 1, 2].every(k => piece[a].lo[k] <= piece[b].hi[k] + 0.2 && piece[b].lo[k] <= piece[a].hi[k] + 0.2);
  const lead = new Map(alive.map(j => [j, j]));                       // piece -> the bone it rides
  const members = new Map(alive.map(j => [j, [j]]));                  // bone -> its pieces
  const target = Math.ceil(joints.length * QUARTER);
  for (const tol of TOLS) {
    if (members.size <= target) break;
    const pairs = [];
    for (const a of alive) for (const b of alive) if (a < b && near(a, b) && lead.get(a) !== lead.get(b)) pairs.push([gap(a, b), a, b]);
    pairs.sort((x, y) => x[0] - y[0]);
    for (const [g, a, b] of pairs) {
      if (members.size <= target || g > tol) break;
      const A = lead.get(a), B = lead.get(b);
      if (A === B) continue;
      const big = size(piece[A]) >= size(piece[B]) ? A : B, small = big === A ? B : A;
      if (!members.get(small).every(m => gap(m, big) <= tol)) continue;
      for (const m of members.get(small)) lead.set(m, big);
      members.get(big).push(...members.get(small)); members.delete(small);
    }
  }
  // the inner faces: a merged piece's triangles back to back with another member's (a common cut)
  const P = prims.map(p => p.getAttribute('POSITION'));
  const triGeo = ([pi, a, b, c]) => {
    const [A, B, C] = [a, b, c].map(v => P[pi].getElement(v, []));
    const n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
    const l = Math.hypot(...n) || 1;
    return { A, B, C, n: n.map(v => v / l), m: [0, 1, 2].map(k => (A[k] + B[k] + C[k]) / 3) };
  };
  const inside = (g, p) => {                                            // p in triangle g's plane and within its edges
    const d = (p[0] - g.A[0]) * g.n[0] + (p[1] - g.A[1]) * g.n[1] + (p[2] - g.A[2]) * g.n[2];
    if (Math.abs(d) > 0.01) return false;
    const e = (U, V) => { const x = [V[0] - U[0], V[1] - U[1], V[2] - U[2]], y = [p[0] - U[0], p[1] - U[1], p[2] - U[2]];
      return (x[1] * y[2] - x[2] * y[1]) * g.n[0] + (x[2] * y[0] - x[0] * y[2]) * g.n[1] + (x[0] * y[1] - x[1] * y[0]) * g.n[2]; };
    return e(g.A, g.B) >= -1e-4 && e(g.B, g.C) >= -1e-4 && e(g.C, g.A) >= -1e-4;
  };
  const gone = new Set();
  for (const ms of members.values()) {
    if (ms.length < 2) continue;
    const all = ms.flatMap(m => piece[m].tris.map(t => ({ t, m, g: triGeo(t) })));
    for (const x of all) for (const y of all) {
      if (x.m === y.m || x.g.n[0] * y.g.n[0] + x.g.n[1] * y.g.n[1] + x.g.n[2] * y.g.n[2] > -0.99) continue;
      if (inside(y.g, x.g.m)) { gone.add(x.t); break; }
    }
  }
  // the bones kept, in their old order; the primitives' triangles and joints rewritten
  const bones = [...members.keys()].sort((a, b) => a - b), slot = new Map(bones.map((b, i) => [b, i]));
  const before = piece.reduce((n, q) => n + q.tris.length, 0);
  for (const [pi, p] of prims.entries()) {
    const jt = p.getAttribute('JOINTS_0'), keep = [];
    for (const j of alive) for (const t of piece[j].tris) if (t[0] === pi && !gone.has(t)) keep.push(t[1], t[2], t[3]);
    for (let v = 0; v < jt.getCount(); v++) {
      const old = jt.getElement(v, [])[0];
      jt.setElement(v, [lead.has(old) ? slot.get(lead.get(old)) : 0, 0, 0, 0]);
    }
    p.getIndices().setArray(new Uint32Array(keep));
  }
  const ib = new Float32Array(bones.length * 16);
  bones.forEach((b, i) => ib.set(ibm[b], i * 16));
  skin.getInverseBindMatrices().setArray(ib);
  for (const [j, n] of joints.entries()) {
    if (slot.has(j)) continue;
    skin.removeJoint(n);
    for (const s of Object.values(chans[j])) s.dispose();
    n.dispose();
  }
  for (const c of anim.listChannels()) if (!c.getTargetNode()) c.dispose();
  const kept = prims.reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
  const ratio = Math.min(1, before * QUARTER / kept);
  for (const x of root.listExtensionsUsed()) if (['EXT_meshopt_compression', 'KHR_mesh_quantization'].includes(x.extensionName)) x.dispose();
  // the normals dropped so the pieces' faces weld across their edges (each face had its own): they come back flat
  // after; the cut faces' uvs zeroed, as `core` is one plain colour (src/render/destruction/collapse.ts), so they weld
  // across too
  for (const p of prims) {
    p.setAttribute('NORMAL', null);
    if (p.getMaterial()?.getName() === 'core') p.getAttribute('TEXCOORD_0')?.setArray(new Float32Array(p.getAttribute('TEXCOORD_0').getCount() * 2));
  }
  await doc.transform(dequantize(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: Number(process.env.ERROR ?? 0.05) }));
  // what the simplifier leaves at the cells' hard edges: each bone's own triangles simplified again on their own (so no
  // triangle ever spans two bones), across the seams, down to their share of the quarter; a piece never below one
  // box's 12 triangles
  const mid = prims.reduce((n, p) => n + p.getIndices().getCount() / 3, 0), share = Math.min(1, before * QUARTER / mid);
  for (const p of prims) {
    const pos = p.getAttribute('POSITION').getArray(), jt = p.getAttribute('JOINTS_0'), idx = p.getIndices().getArray();
    const by = new Map();
    for (let i = 0; i < idx.length; i += 3) {
      const b = jt.getElement(idx[i], [])[0];
      if (!by.has(b)) by.set(b, []);
      by.get(b).push(idx[i], idx[i + 1], idx[i + 2]);
    }
    const out = [];
    for (const tri of by.values()) {
      const n = tri.length / 3, want = Math.max(Math.min(12, n), Math.round(n * share));
      let [r] = MeshoptSimplifier.simplify(new Uint32Array(tri), pos, 3, want * 3, Number(process.env.EDGE ?? 0.25), ['Sparse', 'Permissive', 'ErrorAbsolute']);
      if (process.env.SLOPPY && r.length > want * 3 * 1.3) [r] = MeshoptSimplifier.simplifySloppy(new Uint32Array(tri), pos, 3, null, want * 3, 0.5);
      out.push(...(r.length ? r : tri));
    }
    p.getIndices().setArray(new Uint32Array(out));
  }
  await doc.transform(unweld(), normals({ overwrite: true }), weld(), resample({ tolerance: Number(process.env.TOLERANCE ?? 5e-3) }), prune({ keepAttributes: true }));
  const after = prims.reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
  const sc = root.listScenes()[0].listChildren()[0], ex = sc.getExtras() ?? {};
  sc.setExtras({ ...ex, about: `${ex.about ?? ''} The far level of detail (tools/far_lod.mjs): rubble fewer, cells merged, ${bones.length} bones, ${after} triangles.` });
  const out = file.replace(/\.glb$/, '_far.glb');
  await io.write(out, doc);
  console.log(out, JSON.stringify({ pieces: joints.length, rubbleKept: rubble.length - dropped.size, bones: bones.length, innerDropped: gone.size, triangles: [before, kept, after] }));
}
