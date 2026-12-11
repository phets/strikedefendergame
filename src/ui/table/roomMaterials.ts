/**
 * The table's top (a video game's chapter screen; the owner's pick of the 1980s tables, 2026-12-11: take 2, the
 * Bundeswehr blue-grey Formica): one plastic laminate read by the world's own place, a fine fleck in it and a faint
 * mottle, a satin sheen, nothing seen to repeat.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, mx_noise_float, positionWorld, smoothstep, vec3 } from 'three/tsl';

/** The Formica: its colour, the fleck's size (cells a metre: the case stands for an 80 cm one, so the fleck is drawn
 * that much larger), the share of light and dark specks, the mottle, the roughness. */
const FORMICA = { color: 0x515a61, fleckPerM: 210, light: 0.13, dark: 0.16, mottle: 0.05, rough: 0.5 } as const;

/** The table top's Formica. */
/** The table's top; `shade` (projector.ts inkShade) multiplied over its colour: the slide's black ink darkens it. */
export function formica(shade?: THREE.Node<'float'>): THREE.MeshStandardNodeMaterial {
  const c = new THREE.Color(FORMICA.color), at = positionWorld.xz;
  const m = new THREE.MeshStandardNodeMaterial({ roughness: FORMICA.rough, metalness: 0 });
  // (Two fine noises, each thresholded into small specks: a pale fleck and a dark one; a slow mottle under them.)
  const a = mx_noise_float(at.mul(FORMICA.fleckPerM)), b = mx_noise_float(at.mul(FORMICA.fleckPerM * 0.83).add(17.1));
  const pale = smoothstep(0.42, 0.55, a).mul(FORMICA.light), dark = smoothstep(0.4, 0.56, b).mul(FORMICA.dark);
  const mottle = mx_noise_float(at.mul(3.1)).mul(FORMICA.mottle);
  const own = vec3(c.r, c.g, c.b).mul(float(1).add(pale).sub(dark).add(mottle));
  m.colorNode = shade ? own.mul(shade) : own;
  return m;
}
