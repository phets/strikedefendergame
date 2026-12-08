/**
 * The woods the flood sweeps (in the strike video game; the owner's word of 2026-12-08: "trees and houses in its path
 * drawn as hit"): as the scorch (scorch.ts), a small picture over the flood's cells, 0 to 1, how swept each place is;
 * every tree's material reads it at its own place (sweptAt): its crown torn away in clumps (the leaves' and the far
 * woods' cards lost, the canopy's hull cut), its trunk left standing, muddied. The picture only: set by the flood's
 * layer (src/render/flood/floodLayer.ts) from the rules' flood table and the time, so a time draws the same.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, Fn, If, mix, mx_noise_float, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';

/** Nowhere swept, until a flood's field is put in place. */
const NONE = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
NONE.needsUpdate = true;
const map = texture(NONE), place = uniform(new THREE.Vector4(0, 0, 1, 1));

/** How swept world (`east`, `north`) is, m: 0 untouched, to 1. */
export function sweptAt(east: THREE.Node<'float'>, north: THREE.Node<'float'>): THREE.Node<'float'> {
  return map.sample(vec2(east.sub(place.x).div(place.z), north.sub(place.y).div(place.w))).r as THREE.Node<'float'>;
}

/** Whether a leaf or card at world `at` (three's axes) is left, `swept` there: torn away in clumps (a noise a few metres
 * across), all of it once wholly swept; 1 left, 0 gone (an alpha's factor). Its noise only where something is swept. */
export const sweptKept = Fn(([at, swept]: [THREE.Node<'vec3'>, THREE.Node<'float'>]) => {
  const out = float(1).toVar();
  If(swept.greaterThan(0.002), () => { out.assign(step(swept.mul(1.15), mx_noise_float(at.mul(0.25)).mul(0.5).add(0.5))); });
  return out;
}) as unknown as (at: THREE.Node<'vec3'>, swept: THREE.Node<'float'>) => THREE.Node<'float'>;

/** `colour` muddied where `swept`: the flood's brown left on what stands. */
export function muddied(colour: THREE.Node<'vec3'>, swept: THREE.Node<'float'>): THREE.Node<'vec3'> {
  return mix(colour, vec3(0.11, 0.085, 0.055), smoothstep(0, 0.6, swept).mul(0.75)) as THREE.Node<'vec3'>;
}

/** The field over `box` (corner, cells across and up, each `cell` m): its bytes (rows south to north), which the caller
 * fills, and `changed()` after. */
export function useSwept(box: { x0: number; y0: number; across: number; up: number; cell: number }) {
  const data = new Uint8Array(box.across * box.up), tex = new THREE.DataTexture(data, box.across, box.up, THREE.RedFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  map.value = tex;
  place.value.set(box.x0, box.y0, box.across * box.cell, box.up * box.cell);
  return {
    data,
    /** The field's bytes changed: sent again. */
    changed(): void { tex.needsUpdate = true; },
    /** Put away (nowhere swept). */
    dispose(): void { map.value = NONE; place.value.set(0, 0, 1, 1); tex.dispose(); },
  };
}
