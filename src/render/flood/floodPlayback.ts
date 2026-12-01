/**
 * The Ecker valley's flood played back (a video game prototype, not in play; the owner, 2026-12-01: "Buildings, and
 * floods too"; the lead's destruction-prototypes.md, B): tools/flood/damBreak.py's offline dam-break, its frames of depth
 * and velocity every FRAME_S s, drawn on patch-eckerdam as a water surface over the drawn ground. Two frames at a time on
 * the GPU (their depth and speed in one texture each), blended between in the vertex shader; the surface the drawn ground
 * plus the depth, dry cells left out; foam where the water runs fast or is thin and breaking. On with `?flood` (from the
 * battle's start; `?floodSpeed=4` plays it four times as fast); `window.__flood.at(t)` holds it at t s for pictures.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mix, positionLocal, smoothstep, texture, uniform, uv, vec3 } from 'three/tsl';

/** The flood's file's description (flood.json). */
interface FloodMeta { box: { x0: number; y0: number; size: number }; cell: number; n: number; frameS: number; frames: number }

/** Below this depth a cell is dry (not drawn), m; foam from this speed to the next, m/s, and on water thinner than THIN m. */
const DRY = 0.08, FOAM = { from: 2.5, to: 7 } as const, THIN = 0.6;

/** The flood on the patch: its mesh, `update` (each frame, the battle's clock or the held time), and its size. */
export interface FloodPlayback { mesh: THREE.Mesh; update(now: number): void; bytes: number; frames: number }

/** The flood whose frames are at `binUrl` and description at `jsonUrl`, on the drawn ground `groundAt`; null on any patch
 * but its own (`box`). */
export async function floodPlayback(binUrl: string, jsonUrl: string, bedUrl: string, groundAt: (x: number, y: number) => number, box: { x0: number; y0: number; size: number }): Promise<FloodPlayback | null> {
  const meta = (await (await fetch(jsonUrl)).json()) as FloodMeta;
  // (Only on its own patch.)
  if (meta.box.x0 !== box.x0 || meta.box.y0 !== box.y0 || meta.box.size !== box.size) return null;
  const bytes = new Uint8Array(await (await fetch(binUrl)).arrayBuffer()), bed = new Float32Array(await (await fetch(bedUrl)).arrayBuffer());
  const n = meta.n, cells = n * n, frameBytes = cells * 4;
  // One texture a frame slot: depth (m) and the speed (m/s), both as floats (half floats would do).
  const slot = () => { const t = new THREE.DataTexture(new Float32Array(cells * 4), n, n, THREE.RGBAFormat, THREE.FloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const a = slot(), b = slot();
  const fill = (t: THREE.DataTexture, k: number) => {
    const at = Math.min(meta.frames - 1, Math.max(0, k)) * frameBytes, d = new Uint16Array(bytes.buffer, bytes.byteOffset + at, cells), u = new Int8Array(bytes.buffer, bytes.byteOffset + at + cells * 2, cells), v = new Int8Array(bytes.buffer, bytes.byteOffset + at + cells * 3, cells), px = t.image.data as Float32Array;
    for (let c = 0; c < cells; c++) { px[4 * c] = d[c]! / 100; px[4 * c + 1] = Math.hypot(u[c]!, v[c]!) / 4; }
    t.needsUpdate = true;
  };
  // The surface: a grid over the patch, each vertex on the ground the water ran on (the solver's bed: the reservoir's
  // estimated bottom and the breach, below the drawn ground there; elsewhere the drawn ground), an attribute.
  const size = meta.box.size, geo = new THREE.PlaneGeometry(size, size, n - 1, n - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, ground = new Float32Array(pos.count);
  for (let k = 0; k < pos.count; k++) {
    const x = meta.box.x0 + size / 2 + pos.getX(k), y = meta.box.y0 + size / 2 - pos.getZ(k);
    const i = Math.round((x - meta.box.x0) / meta.cell), j = Math.round((y - meta.box.y0) / meta.cell), b = bed[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
    ground[k] = b !== undefined && b < groundAt(x, y) - 0.5 ? b : groundAt(x, y);
  }
  geo.setAttribute('ground', new THREE.BufferAttribute(ground, 1));
  const blend = uniform(0), A = texture(a, uv()), B = texture(b, uv());
  // (The grid's uv runs from its south-west: three's PlaneGeometry turned flat has v up the north, as the rows are.)
  const depth = mix(A.r, B.r, blend), speed = mix(A.g, B.g, blend);
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0 });
  mat.positionNode = vec3(positionLocal.x, attribute<'float'>('ground', 'float').add(depth).add(0.15), positionLocal.z);
  const foam = smoothstep(float(FOAM.from), float(FOAM.to), speed).max(float(1).sub(smoothstep(float(DRY), float(THIN), depth)).mul(0.6));
  mat.colorNode = mix(vec3(0.07, 0.085, 0.07), vec3(0.62, 0.6, 0.55), foam);
  mat.roughnessNode = mix(float(0.18), float(0.85), foam);
  mat.opacityNode = smoothstep(float(DRY * 0.5), float(DRY), depth);
  mat.alphaTest = 0.5;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(meta.box.x0 + size / 2, 0, -(meta.box.y0 + size / 2));
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.name = 'flood';
  let shownA = -1, held: number | null = null, started: number | null = null;
  const speedUp = Number(new URLSearchParams(globalThis.location?.search ?? '').get('floodSpeed') ?? 1) || 1;
  (globalThis as unknown as { __flood: unknown }).__flood = { at: (t: number | null) => { held = t; }, frames: meta.frames, frameS: meta.frameS };
  return {
    mesh, bytes: bytes.byteLength, frames: meta.frames,
    update(now) {
      started ??= now;
      const t = held ?? ((now - started) / 1000) * speedUp, f = t / meta.frameS, k = Math.floor(f);
      if (k !== shownA) { fill(a, k); fill(b, k + 1); shownA = k; }
      blend.value = Math.min(1, Math.max(0, f - k));
    },
  };
}
