/**
 * Window depth (the owner's "far from AAA" list, the lead's item 3): behind each window's glass a room, drawn by
 * interior mapping. The eye's ray goes through the pane into a box ROOM.depth m deep behind the opening's quad, as wide
 * and high as the opening, and the face it meets gives the colour: the back wall, the side walls, the floor or the
 * ceiling, each its own tone, darker the deeper; a curtain on some windows, drawn part way across. The pane's own
 * picture (the sky's reflection, trim.json's glass) is laid over it by the angle (Schlick's fresnel), so a window seen
 * straight on shows its room and one seen at a slant shows the sky.
 *
 * The opening's quad carries its place in the picture (aTile, 0..1 across and up) and its direction along the wall
 * (aAlong) and its size in metres (aSize: trim.json's; a size from the screen's derivatives flickered).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, fract, min, mix, normalize, positionWorld, select, sin, uniform, vec3 } from 'three/tsl';

type F = THREE.Node<'float'>;
type V = THREE.Node<'vec3'>;

/** The room behind a window: its depth, m; its faces' tones (linear: back wall, side walls, floor, ceiling), and the
 * share of windows with a curtain. */
// (Dim: a room seen from the sunny street is far darker than the street.)
const ROOM = { depth: 3.2, back: [0.1, 0.085, 0.065], side: [0.065, 0.055, 0.045], floor: [0.035, 0.026, 0.018], ceiling: [0.13, 0.12, 0.105], curtain: 0.55 } as const;

/** Whether the rooms are drawn (the picture settings' low rungs leave the pane's own picture: src/render/core/quality.ts). */
export const ROOMS_ON = uniform(1);

/** The colour seen through a window's glass, as much as `glassy` (0..1, soft at the glass's edge), over `pane` (the
 * picture's own colour). */
export function windowRoom(pane: V, glassy: F): V {
  const tile = attribute<'vec2'>('aTile', 'vec2'), along = normalize(attribute<'vec3'>('aAlong', 'vec3')), out = normalize(attribute<'vec3'>('normal', 'vec3'));
  const up = vec3(0, 1, 0), p = positionWorld;
  // The opening's size, m (trim.json's, per vertex).
  const size = attribute<'vec2'>('aSize', 'vec2'), W = size.x.max(0.3), H = size.y.max(0.3);
  // The eye's ray in the room's box (0..1 across, 0..1 up, 0..1 deep).
  const ray = normalize(p.sub(cameraPosition)), d = vec3(ray.dot(along).div(W), ray.dot(up).div(H), ray.dot(out).negate().div(ROOM.depth));
  const s = tile.x, t = tile.y;
  const tx = select(d.x.greaterThan(0), float(1).sub(s), s.negate()).div(d.x.add(select(d.x.greaterThan(0), float(1e-5), float(-1e-5))));
  const ty = select(d.y.greaterThan(0), float(1).sub(t), t.negate()).div(d.y.add(select(d.y.greaterThan(0), float(1e-5), float(-1e-5))));
  const tz = float(1).div(d.z.max(1e-5)), hit = min(min(tx, ty), tz);
  const at = vec3(s, t, float(0)).add(d.mul(hit));
  const lin = (c: readonly number[]) => vec3(c[0]!, c[1]!, c[2]!);
  // The face met: the back wall, else a side wall, else the floor or the ceiling; darker the deeper it is met.
  const face: V = select(hit.equal(tz), lin(ROOM.back), select(hit.equal(tx), lin(ROOM.side), select(d.y.lessThan(0), lin(ROOM.floor), lin(ROOM.ceiling))));
  let room: V = face.mul(float(1).sub(at.z.mul(0.35)));
  // The window's own seed: from its middle in the world (the place's middle, 0.5, back along and down).
  const middle = p.sub(along.mul(s.sub(0.5).mul(W))).sub(up.mul(t.sub(0.5).mul(H))), seed = fract(sin(middle.x.mul(12.9898).add(middle.z.mul(78.233)).add(middle.y.mul(37.719))).mul(43758.5453));
  // A curtain on some: pale cloth hanging just inside the glass from one side, part way across.
  const hasCurtain = seed.lessThan(ROOM.curtain), reach = fract(seed.mul(7.13)).mul(0.35).add(0.15);
  const inCurtain = select(seed.lessThan(ROOM.curtain / 2), s.lessThan(reach), s.greaterThan(float(1).sub(reach)));
  // (Its folds soft, a sine across: a sawtooth sparkled at a distance.)
  const cloth = vec3(0.3, 0.27, 0.21).mul(sin(s.mul(W).mul(40)).mul(0.12).add(0.88));
  room = select(hasCurtain.and(inCurtain), cloth, room.mul(fract(seed.mul(3.7)).mul(0.6).add(0.7)));
  // The pane's reflection over the room by the angle (Schlick, glass's 4 % head on).
  const cos = ray.dot(out).negate().clamp(0, 1), fresnel = float(0.04).add(float(0.96).mul(float(1).sub(cos).pow(5)));
  const glass = mix(room, pane, fresnel.mul(0.7).add(0.3));
  return mix(pane, glass, glassy.mul(ROOMS_ON));
}
