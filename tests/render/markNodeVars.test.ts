/**
 * The marks' shader reads no value it has not set (a video game; src/render/marks/markNode.ts). TSL declares a node
 * where it is first built: built first inside a branch, it is set only there, and a read after the branch, or in the
 * next shape's turn of the loop, takes whatever an earlier shape left. On 2026-12-11 a solid stroke's casing read the
 * last dashed shape's `reach` (or 0) and inked the whole tile under it: the dark squares round the pointer while a
 * strike was aimed. The shader is built to WGSL here, without a GPU, and every `nodeVar` read is checked to have been
 * set before it on every path (in its block, or in both arms of an if before it).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { float, texture, vec3 } from 'three/tsl';
import { markLayer } from '../../src/render/marks/markLayer';
import { emptyAtlas } from '../../src/render/marks/faces';
import { markUniforms, marksOver } from '../../src/render/marks/markNode';

/** The marks over a flat grey picture, built to WGSL's fragment shader with a renderer that never meets a GPU. */
function marksShader(): string {
  const gpu = markLayer({ x0: 0, y0: -3200, size: 6400 }, emptyAtlas()).gpu;
  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = marksOver(gpu, markUniforms(), vec3(0.5), texture(new THREE.DepthTexture(4, 4)), float(1));
  const canvas = { style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => null } as unknown as HTMLCanvasElement;
  const renderer = new THREE.WebGPURenderer({ canvas });
  // (Not initialised: the builder only asks which features there are and the renderer's samples.)
  // (No bindings either: r187 keeps them null until init, and the builder shares a bind group through them only when
  // they are there; which group a uniform sits in changes no statement this test reads.)
  Object.assign(renderer, { hasFeature: () => true, _bindings: undefined });
  Object.assign(renderer.backend, { renderer });
  // (three's types leave out the builder's own build() and the code it writes.)
  const builder = new THREE.WGSLNodeBuilder(new THREE.Mesh(new THREE.PlaneGeometry(), material), renderer) as unknown as { build(): void; fragmentShader: string };
  Object.assign(builder, { camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene() });
  builder.build();
  return builder.fragmentShader;
}

/** A line of the shader: a statement, or a block (`if`, `else`, `for`, a function) and what it holds. */
interface Block { head: string; body: (string | Block)[] }

/** The shader's lines as nested blocks (TSL writes one statement or one brace a line). */
function blocksOf(code: string): Block {
  const root: Block = { head: '', body: [] }, open: Block[] = [root];
  for (const raw of code.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('}')) open.pop();
    if (line.endsWith('{')) { const b: Block = { head: line, body: [] }; open[open.length - 1]!.body.push(b); open.push(b); continue; }
    if (!line.startsWith('}')) open[open.length - 1]!.body.push(line);
  }
  return root;
}

const VAR = /\bnodeVar\d+\b/g;

/** The `nodeVar`s read in `block` before they are surely set (`set`: those set on every path so far), as text; returns
 * those set on every path through it. A loop's body may run no times: what it sets is not sure after it. */
function unsetReads(block: Block, set: ReadonlySet<string>, out: string[]): Set<string> {
  const now = new Set(set), body = block.body;
  for (let k = 0; k < body.length; k++) {
    const s = body[k]!;
    if (typeof s === 'string') {
      const m = /^(nodeVar\d+)(\.\w+)?\s*=(?!=)/.exec(s), right = m ? s.slice(m[0].length) : s;
      // (A swizzle's assignment reads the rest of the vector.)
      for (const v of [...right.matchAll(VAR)].map(x => x[0]).concat(m?.[2] ? [m[1]!] : [])) if (!now.has(v)) out.push(`${v} in: ${s.slice(0, 90)}`);
      if (m && !m[2]) now.add(m[1]!);
      continue;
    }
    for (const v of s.head.matchAll(VAR)) if (!now.has(v[0])) out.push(`${v[0]} in: ${s.head}`);
    const inside = unsetReads({ head: '', body: s.body }, now, out), next = body[k + 1];
    if (s.head.startsWith('if') && next && typeof next !== 'string' && next.head.replace(/^\}\s*/, '').startsWith('else')) {
      const other = unsetReads({ head: '', body: next.body }, now, out);
      for (const v of inside) if (other.has(v)) now.add(v);
      k++;
    }
  }
  return now;
}

describe("the marks' shader", () => {
  it('reads no value before it is set on every path (no shape reads the last shape\'s measure)', () => {
    const main = blocksOf(marksShader()).body.find(b => typeof b !== 'string' && b.head.startsWith('fn main')) as Block;
    expect(main).toBeDefined();
    const out: string[] = [];
    unsetReads(main, new Set(), out);
    expect(out).toEqual([]);
  });
});
