/**
 * The forest scorched by the battle's blasts (in the strike video game; the owner's ruling of 2026-12-01, through the
 * lead on 2026-12-02: "near blasts in forest: blackened ground plus charred trees (darker, needles lost), with no change
 * to cover in the rules"). The picture only, worked out from the battle's landed bursts (the snapshot's marks), so the
 * same battle draws the same scorch, and a new battle (or a replay from its start) none until its own.
 *
 * A small picture over the battle's patch (SCORCH.cell m a texel, one byte each) holds how burnt each place is, 0 to 1:
 * each burst that lands in or beside the woods stamps a soft disc of SCORCH.reach of its radius. Every tree's material
 * (near trees, stand-ins, the canopy hull) and the ground read it at their own place (scorchAt), as they read the
 * slope's shade (slopeShade.ts): leaves and needles darker and lost in clumps, bark and ground blackened.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { Fn, If, float, mix, mx_noise_float, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { markShadowsChanged } from '../core/shadowWatch';
import type { PatchBox } from '../../area/patchBox';

/** The field: its texel, m; a burst's scorched reach over its radius; the burn at its middle (more where bursts
 * overlap, to 1); and how far from the woods a burst still scorches them, m. */
export const SCORCH = { cell: 4, reach: 1.4, middle: 0.85, nearWoods: 20 } as const;

/** A landed burst as the field reads it: where (m, the area's frame) and its radius (m). */
interface Scorched { x: number; y: number; radius: number }

/** The field over `box` (corner, width and height, m): its bytes (rows south to north), its texels a row (`n`) and its
 * rows (`ny`). */
interface ScorchField { data: Uint8Array; n: number; ny: number; box: PatchBox }

/** An empty field over `box`. */
export function createScorchField(box: PatchBox): ScorchField {
  const n = Math.max(1, Math.ceil(box.w / SCORCH.cell)), ny = Math.max(1, Math.ceil(box.h / SCORCH.cell));
  return { data: new Uint8Array(n * ny), n, ny, box };
}

/** Burst `b` stamped into `f`: a soft disc (full to half its reach, fading to its edge), added and kept within 1. */
export function stamp(f: ScorchField, b: Scorched): void {
  const reach = b.radius * SCORCH.reach, c = SCORCH.cell, i0 = Math.floor((b.x - reach - f.box.x0) / c), i1 = Math.ceil((b.x + reach - f.box.x0) / c);
  const j0 = Math.floor((b.y - reach - f.box.y0) / c), j1 = Math.ceil((b.y + reach - f.box.y0) / c);
  for (let j = Math.max(0, j0); j <= Math.min(f.ny - 1, j1); j++) {
    for (let i = Math.max(0, i0); i <= Math.min(f.n - 1, i1); i++) {
      const d = Math.hypot(f.box.x0 + (i + 0.5) * c - b.x, f.box.y0 + (j + 0.5) * c - b.y) / reach;
      if (d >= 1) continue;
      const add = SCORCH.middle * (d < 0.5 ? 1 : 1 - (d - 0.5) / 0.5), k = j * f.n + i;
      f.data[k] = Math.min(255, Math.round(f.data[k]! + add * 255 * (1 - f.data[k]! / 255)));
    }
  }
}

/** No scorch anywhere, until a battle's field is put in place. */
const NONE = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
NONE.needsUpdate = true;
const map = texture(NONE), place = uniform(new THREE.Vector4(0, 0, 1, 1));

/** How burnt world (`east`, `north`) is, m: 0 untouched, to 1: the field (filtered between texels) made ragged by a
 * noise some 10 m across, so a blast's patch is not a disc; none where the field has none. */
export function scorchAt(east: THREE.Node<'float'>, north: THREE.Node<'float'>): THREE.Node<'float'> {
  return raggedAt(map.sample(vec2(east.sub(place.x).div(place.z), north.sub(place.y).div(place.w))).r, east, north) as THREE.Node<'float'>;
}

/** The field's `raw` burn at (`east`, `north`) made ragged; its noise only where there is a burn (a branch: nearly every
 * pixel of the woods has none, and the noise on all of them cost the standing frame about a millisecond). */
const raggedAt = Fn(([raw, east, north]: [THREE.Node<'float'>, THREE.Node<'float'>, THREE.Node<'float'>]) => {
  const out = float(0).toVar();
  If(raw.greaterThan(0.002), () => {
    out.assign(raw.mul(1.5).add(mx_noise_float(vec2(east, north).mul(0.1)).mul(0.45)).sub(0.1).clamp(0, 1).mul(smoothstep(0, 0.08, raw)));
  });
  return out;
});

/** Burnt's looks: charcoal (linear), and how dark bark and ground go at the worst (a share of their own colour). */
export const CHAR = { colour: [0.035, 0.031, 0.028], bark: 0.22, ground: 0.3, lost: 0.9 } as const;

/** `colour` charred by `burnt` (0 to 1): toward charcoal, wholly from about half burnt (the needles go more slowly:
 * kept). */
export function charred(colour: THREE.Node<'vec3'>, burnt: THREE.Node<'float'>): THREE.Node<'vec3'> {
  return mix(colour, vec3(...CHAR.colour), smoothstep(0.02, 0.55, burnt).mul(0.94)) as THREE.Node<'vec3'>;
}

/** Whether a leaf or needle at world `at` (three's axes) is kept, `burnt` there: lost in clumps (a noise a metre or two
 * across), more of them the more burnt; 1 kept, 0 lost (an alpha's factor). */
export function kept(at: THREE.Node<'vec3'>, burnt: THREE.Node<'float'>): THREE.Node<'float'> {
  return keptAt(at, burnt) as THREE.Node<'float'>;
}

/** kept's test, its noise only where there is a burn. */
const keptAt = Fn(([at, burnt]: [THREE.Node<'vec3'>, THREE.Node<'float'>]) => {
  const out = float(1).toVar();
  If(burnt.greaterThan(0), () => { out.assign(step(burnt.mul(CHAR.lost), mx_noise_float(at.mul(0.7)).mul(0.5).add(0.5))); });
  return out;
});

/** The battle's scorch: `sync` (each frame, with the snapshot's landed bursts) stamps those new since the last frame
 * that land in or beside the woods (`isWoods`), and starts afresh when the list is shorter (a new battle); the field's
 * texture is what scorchAt reads; `isWoods` its woods (the pictures'). */
export interface Scorch { sync(landed: readonly Scorched[]): void; field: ScorchField; isWoods: (x: number, y: number) => boolean }

/** No scorch anywhere (a world without woods of its own: the last world's field put away). */
export function noScorch(): void {
  map.value = NONE;
  place.value.set(0, 0, 1, 1);
}

/** The scorch over `box`, its bursts' woods by `isWoods` (x, y in the area's frame). */
export function useScorch(box: PatchBox, isWoods: (x: number, y: number) => boolean): Scorch {
  const field = createScorchField(box), tex = new THREE.DataTexture(field.data, field.n, field.ny, THREE.RedFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  map.value = tex;
  place.value.set(box.x0, box.y0, field.n * SCORCH.cell, field.ny * SCORCH.cell);
  let seen = 0;
  const nearWoods = (b: Scorched) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isWoods(b.x + dx! * SCORCH.nearWoods, b.y + dy! * SCORCH.nearWoods));
  return {
    field,
    isWoods,
    sync(landed) {
      if (landed.length === seen) return;
      if (landed.length < seen) { field.data.fill(0); seen = 0; }
      for (const b of landed.slice(seen)) if (nearWoods(b)) stamp(field, b);
      seen = landed.length;
      tex.needsUpdate = true;
      // (The trees' shadows lose their burnt clumps too: drawn again.)
      markShadowsChanged();
    },
  };
}
