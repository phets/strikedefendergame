/**
 * The tracks' links running round their wheels as the vehicle drives (the lead's tank levels item): the tread faces'
 * texture shifted along the track by how far that side's track has run. The T-72's layout (assets/vehicles/t72/t72.json,
 * shared strip) maps one link tile, `track_outer` or `track_inner`, onto each segment of the track, its v along the
 * track; the shift wraps v inside its tile, so the links repeat seamlessly. The track's edge faces (`track_edge`) stay
 * still (too thin to show it). How far each side has run is kept here per vehicle, from its pose between frames.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { dFdx, dFdy, float, fract, select, uv, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { UnitPose } from '../view';

/** The link tiles' v ranges in the texture (t72.json shared rects track_outer and track_inner), and where the edge
 * faces' tile starts. */
const OUTER = [0.894531, 0.925781] as const, INNER = [0.933594, 0.964844] as const, EDGE_FROM = 0.968;
/** A jump between two frames longer than this, m, is a jump in time (a scrub, a restart), not driving. */
const JUMP_M = 40;

/** The texture coordinates of a tread face, shifted by `links` links (positive as the vehicle drives forward), and their
 * slopes for the texture's level of detail (taken from the unshifted coordinates, so the wrap draws no seam). */
export function scrolledUv(links: Node<'float'>) {
  const st = uv(), v = st.y, inOuter = v.lessThan((OUTER[1] + INNER[0]) / 2);
  const v0 = select(inOuter, float(OUTER[0]), float(INNER[0])), h = select(inOuter, float(OUTER[1] - OUTER[0]), float(INNER[1] - INNER[0]));
  // (On the T-72's tread faces v grows the way the track runs as the vehicle drives forward (rear along the bottom,
  // forward along the top; measured on the tread faces of both levels), so the picture there comes from v − links.)
  const shifted = v0.add(fract(v.sub(v0).div(h).sub(links)).mul(h));
  return { uv: vec2(st.x, select(v.greaterThan(EDGE_FROM), v, shifted)), dx: dFdx(st), dy: dFdy(st) };
}

/** The length of track one link tile covers on the mesh `geometry`, in its own units (the median over its tread faces). */
export function linkLength(geometry: THREE.BufferGeometry): number {
  const pos = geometry.getAttribute('position'), st = geometry.getAttribute('uv'), index = geometry.getIndex(), lengths: number[] = [];
  const at = (k: number) => (index ? index.getX(k) : k), count = index ? index.count : pos.count;
  for (let t = 0; t < count; t += 3) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      // (Only the edges along the track: u stays put along them, and changes across.)
      const i = at(t + a), j = at(t + b), dv = Math.abs(st.getY(j) - st.getY(i));
      if (st.getY(i) > EDGE_FROM || dv < 0.02 || Math.abs(st.getX(j) - st.getX(i)) > 0.01) continue;
      const len = Math.hypot(pos.getX(j) - pos.getX(i), pos.getY(j) - pos.getY(i), pos.getZ(j) - pos.getZ(i));
      lengths.push(len / (dv / (OUTER[1] - OUTER[0])));
    }
  }
  lengths.sort((p, q) => p - q);
  return lengths[lengths.length >> 1] ?? 1;
}

/** Each vehicle's track run so far, left and right, m: forward as it drives, the outer side further on a turn. */
export function createTrackRuns() {
  const last = new Map<string, { x: number; y: number; heading: number; left: number; right: number }>();
  return {
    /** The runs of `u` after its pose this frame; `halfGauge` the drawn distance from its middle to a track, m. */
    of(u: UnitPose, halfGauge: number): { left: number; right: number } {
      const was = last.get(u.id);
      if (!was || Math.hypot(u.x - was.x, u.y - was.y) > JUMP_M) {
        const now = { x: u.x, y: u.y, heading: u.heading, left: 0, right: 0 };
        last.set(u.id, now);
        return now;
      }
      const ahead = (u.x - was.x) * Math.sin(u.heading) + (u.y - was.y) * Math.cos(u.heading);
      // The heading turns clockwise: turning right, the left track runs further.
      const turn = Math.atan2(Math.sin(u.heading - was.heading), Math.cos(u.heading - was.heading)) * halfGauge;
      was.left += ahead + turn;
      was.right += ahead - turn;
      was.x = u.x;
      was.y = u.y;
      was.heading = u.heading;
      return was;
    },
  };
}
