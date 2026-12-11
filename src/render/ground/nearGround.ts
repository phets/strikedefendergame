/**
 * The near ground (the look trial's step 4b): what stands on the ground round the camera, which the ground's textures
 * alone draw flat — grass in tufts on the meadows and verges (long, its tips pale), on the lawns short, upright and green, the crops' stalks in the fields (grain, maize and
 * potatoes in their rows, clover low, stubble short, nothing on ploughed land).
 *
 * One instanced tuft (a few bent blades, real geometry, so no alpha cut-outs) on a grid of SIDE × SIDE cells CELL m
 * apart that follows the camera; each tuft finds its place and what it is in the vertex stage:
 *
 * - its place: its world cell (so it stands still as the grid moves), jittered by a hash of that cell, its height on
 *   the patch's heights (bilinear, sunk a little);
 * - what grows there: the ground's weights (meadow or the farm layer), the field and its crop (fieldShading.ts
 *   fieldAt), the crop's height and rows (maize and potatoes stand on their rows), the field's 3 m grass margin;
 * - nothing on roads, yards or water (the distance fields, hardEdges.ts);
 * - its colour: the ground's own colour there (patchGround.ts groundSample and groundLife) for grass, the crop's for
 *   stalks, darker at the foot;
 * - wind: the tips sway; the tufts fade to nothing towards the grid's edge, so it has no line.
 *
 * Lit as the ground is (the ground's normal, so a tuft never shows a dark back), receiving the shadows.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { clamp, float, fract, instanceIndex, int, ivec2, mix, mx_noise_float, positionLocal, select, sin, smoothstep, texture, textureLoad, time, transformNormalToView, uniform, uv, varying, vec2, vec3, cos } from 'three/tsl';
import { BATTLE_LOOK } from '../core/battleLook';
import { groundLife, groundSample, type PatchFile } from './patchGround';
import { cropStand, fieldAt, type FieldTextures } from './fieldShading';
import type { EdgeTextures } from './hardEdges';
import { plotAt, type PlotTextures } from '../houses/gardens';

/** TSL values: a number, a colour. */
type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;

/** The grid: SIDE × SIDE tufts CELL m apart (about 54 m each way from the camera). */
const SIDE = 240, CELL = 0.45;
/** A tuft: its blades, and each blade's segments. */
const BLADES = 5, SEGMENTS = 3;

/** One tuft's geometry: BLADES blades round its middle, each a tapering strip bent over, 1 m tall (the shader scales
 * it); uv.y runs from foot to tip. */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let b = 0; b < BLADES; b++) {
    const a = (b / BLADES) * Math.PI * 2 + b * 0.7, r = 0.04 + 0.12 * ((b * 37) % 5) / 5, lean = 0.25 + 0.1 * (b % 3);
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
    const base = pos.length / 3;
    for (let k = 0; k <= SEGMENTS; k++) {
      const t = k / SEGMENTS, w = 0.035 * (1 - t * 0.85), bend = lean * t * t;
      for (const side of [-1, 1]) {
        pos.push(cx + dx * bend + sx * w * side, t * (1 - bend * 0.3), cz + dz * bend + sz * w * side);
        uvs.push(side < 0 ? 0 : 1, t);
      }
      if (k < SEGMENTS) { const v = base + 2 * k; index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
}

/** The near ground: the mesh to add, and `update` (the grid moved under the camera). */
export interface NearGround { mesh: THREE.InstancedMesh; update(camera: THREE.Camera): void }

/** What the near ground reads: the patch and its heights, the ground's weights and colours, the fields, the edges. */
interface NearInputs {
  p: PatchFile;
  heights: Float32Array;
  weights: [THREE.DataTexture, THREE.DataTexture];
  colors: THREE.DataArrayTexture;
  fields: FieldTextures;
  edges: EdgeTextures;
  /** From step 6b: the plots (mown lawns, bare yards, beds, the orchards' longer grass). */
  plots?: PlotTextures;
}

/** The near ground over the patch (the module comment). */
export function createNearGround(t: NearInputs): NearGround {
  const { p } = t, hn = p.heights.nx, hny = p.heights.ny, hs = p.heights.step;
  const heightTex = new THREE.DataTexture(t.heights, hn, hny, THREE.RedFormat, THREE.FloatType);
  heightTex.needsUpdate = true;
  // The grid's corner cell (the camera's cell less half the grid), and the camera, in the area's frame.
  const corner = uniform(new THREE.Vector2()), eye = uniform(new THREE.Vector2());
  const i = float(instanceIndex.mod(SIDE)), j = float(instanceIndex.div(SIDE));
  const cellX = corner.x.add(i), cellY = corner.y.add(j);
  // A cell's own random numbers (from its index folded small: a float hash of numbers in the thousands repeats in
  // stripes, which drew the crops as a woven cloth).
  const cx = cellX.mod(1024), cy = cellY.mod(1024);
  const rand = (a: number, b: number) => fract(sin(cx.mul(a).add(cy.mul(b))).mul(43758.5453));
  const h1 = rand(12.9898, 78.233), h2 = rand(39.3468, 11.135), h3 = rand(73.156, 52.235);
  let east: F = cellX.add(h1).mul(CELL), north: F = cellY.add(h2).mul(CELL);
  // What grows here: the farm layer's field and crop, else meadow.
  const wuv = vec2(east.sub(p.box.x0).div(p.box.w), north.sub(p.box.y0).div(p.box.h));
  const w = texture(t.weights[0], wuv).level(float(0)), meadow = w.r, farm = w.g;
  const f = fieldAt(t.fields, p, east, north);
  const edge = texture(t.fields.edge, wuv).level(float(0)).r.mul(255 * t.fields.edgeUnit);
  const inCrop = f.isField.and(farm.greaterThan(0.5)).and(edge.greaterThan(3));
  const ripe = f.stage.sub(0.5).mul(2).add(mx_noise_float(vec3(east.div(18), north.div(18), 5)).mul(0.25)).clamp(0, 1);
  const stand = cropStand(f.crop, ripe, f.tint);
  // Row crops (rows wider than a tuft): the tuft moves across onto its row.
  const across = vec2(sin(f.angle).negate(), cos(f.angle)), coord = east.mul(across.x).add(north.mul(across.y));
  const onRow = coord.div(stand.rows).round().mul(stand.rows).sub(coord).mul(select(inCrop.and(stand.rows.greaterThan(0.5)), float(1), float(0)));
  east = east.add(across.x.mul(onRow));
  north = north.add(across.y.mul(onRow));
  // Grass: on the meadows, verges and the fields' margins, long (the lead: "long pale ones on meadow and verges"), its
  // height wandering.
  const grassH = mx_noise_float(vec3(east.div(6), north.div(6), 61)).mul(0.2).add(0.52).mul(meadow.add(select(f.isField, float(1), float(0)).mul(farm)).clamp(0, 1));
  // In the gardens: a lawn mown short, a yard bare, beds low, an orchard's grass long.
  const use = t.plots ? plotAt(t.plots, p, east, north).use : null;
  const isLawn = use ? use.equal(int(1)) : null;
  const mown = use ? select(isLawn!, float(0.2), select(use.equal(int(2)), float(0), select(use.equal(int(3)), float(0.6), select(use.equal(int(4)), float(1.3), float(1))))) : float(1);
  const height = select(inCrop, stand.height.mul(h1.mul(0.25).add(0.85)), grassH.mul(mown));
  // Nothing on roads, yards or water.
  const r = texture(t.edges.roads, wuv).level(float(0)), waterEdge = texture(t.edges.water, wuv).level(float(0));
  const clear = smoothstep(float(0), float(0.4), r.r.sub(r.g).mul(25.5)).mul(smoothstep(float(1), float(1.6), r.a.mul(25.5).sub(12.8)))
    .mul(smoothstep(float(0.2), float(0.8), waterEdge.r.sub(waterEdge.g).mul(25.5).min(waterEdge.a.mul(25.5).sub(12.8))));
  // Fade towards the grid's edge.
  const reach = (SIDE / 2) * CELL, d = vec2(east, north).sub(eye).length();
  // Over the last third of its reach the stand thins (fewer tufts) and shortens, so it has no front.
  const fade = smoothstep(float(reach), float(reach * 0.66), d);
  const size = height.mul(clear).mul(fade).mul(select(h2.lessThan(fade.mul(1.2)), float(1), float(0)));
  // The ground under it: bilinear between the heights' cells, sunk 6 cm.
  const gx = clamp(east.sub(p.box.x0).div(hs), 0, hn - 1.001), gy = clamp(north.sub(p.box.y0).div(hs), 0, hny - 1.001);
  const ix = int(gx.floor()), iy = int(gy.floor()), fx = fract(gx), fy = fract(gy);
  const hAt = (dx: number, dy: number) => textureLoad(heightTex, ivec2(ix.add(dx), iy.add(dy))).r;
  const ground = mix(mix(hAt(0, 0), hAt(1, 0), fx), mix(hAt(0, 1), hAt(1, 1), fx), fy).sub(0.06);
  // The blade: turned by its cell's hash, scaled (wider for the crops' leaves), swaying at the tip.
  const turn = h3.mul(Math.PI * 2), c = cos(turn), s = sin(turn), lp = positionLocal;
  // How wide a tuft stands, m per unit: grass spreads (a tuft covers its cell, so a meadow is a sward, not dots);
  // a crop's stalks stand up, close (its density is the grid's).
  // A lawn's blades stand short and upright, close together (the lead: "short upright green on lawns").
  const spread = select(inCrop, float(1.2), isLawn ? select(isLawn, float(0.7), float(1.6)) : float(1.6)), grows = smoothstep(float(0), float(0.08), size);
  // Grain (wheat, barley, rye) carries its ear: the blade's top fifth thicker, and nodding.
  const isGrain = inCrop.and(f.crop.lessThan(int(3))), ear = select(isGrain, smoothstep(float(0.72), float(0.92), uv().y), float(0));
  const lx = lp.x.mul(c).sub(lp.z.mul(s)).mul(spread).mul(ear.mul(0.6).add(1)), lz = lp.x.mul(s).add(lp.z.mul(c)).mul(spread).mul(ear.mul(0.6).add(1));
  const sway = sin(time.mul(1.9).add(east.mul(0.31)).add(north.mul(0.17))).mul(0.06).mul(uv().y.mul(uv().y)).mul(size);
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
  material.positionNode = vec3(east.add(lx.mul(grows)).add(sway), ground.add(lp.y.mul(size)).sub(ear.mul(0.04).mul(size)), north.add(lz.mul(grows)).negate());
  // The colour: the ground's own for grass (a touch lighter, as standing blades catch more light), the crop's for
  // stalks; darker at the foot, lighter at the tip.
  const grass: V = groundLife(groundSample(t.colors, 0, east, north, 2), east, north).mul(1.15);
  // (The crop's table colour is the field's crown seen from above, with its soil and shade between; a stalk standing
  // in the sun is lighter.)
  // A standing stalk in the sun is lighter than its field's crown seen from above (shaded, with soil between); grain
  // the more so, its ears and straw catching the light. The field's own ripeness sets the hue, so the stalks and the
  // field beyond them agree.
  const stalk: V = stand.color.mul(select(isGrain, float(1.6), float(1.35)));
  // A lawn greener and even; the long grass's tips pale, gone to seed and straw.
  const lawn: V = grass.mul(vec3(0.8, 1.08, 0.74)), lawnish = isLawn ? select(isLawn, float(1), float(0)) : float(0);
  const color: V = mix(mix(grass, lawn, lawnish), stalk, select(inCrop, float(1), float(0)));
  const foot = varying(color.mul(h1.mul(0.25).add(0.88)), 'vNearColor');
  const pale = varying(float(1).sub(lawnish).mul(select(inCrop, float(0), float(1))).mul(h2.mul(0.4).add(0.6)), 'vNearPale');
  const tip = uv().y.mul(uv().y), straw = vec3(0.74, 0.7, 0.48).mul(foot.length().mul(1.15));
  material.colorNode = mix(foot.mul(mix(float(0.55), float(1.12), uv().y)), straw, tip.mul(pale).mul(0.45)).mul(ear.mul(0.25).add(1));
  // Lit as the ground: straight up (the blades' own normals would show dark backs from a few metres).
  material.normalNode = transformNormalToView(vec3(0, 1, 0));
  const mesh = new THREE.InstancedMesh(tuftGeometry(), material, SIDE * SIDE);
  mesh.frustumCulled = false;
  // (No grass on the painted model's plaster.)
  mesh.visible = BATTLE_LOOK !== 'painted';
  mesh.receiveShadow = true;
  const update = (camera: THREE.Camera) => {
    const e = camera.position.x, n = -camera.position.z;
    corner.value.set(Math.floor(e / CELL) - SIDE / 2, Math.floor(n / CELL) - SIDE / 2);
    eye.value.set(e, n);
  };
  return { mesh, update };
}
