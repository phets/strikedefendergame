/**
 * The border fence broken where a vehicle drives through it (a video game's rules; the owner, 2026-12-14: "When they
 * cross the border fence, the fence section they crossed should collapse"). On a front whose table has the area's
 * border (FrontSpec `fence`: border.json's lines, the line the fence follows), every step each running vehicle's move,
 * the enemy's and our tanks', is tested against the border's lines; each crossing is kept in the battle
 * (`Battle.fenceBreaks`): where, when, and the way the vehicle drove, so the picture lays the fence's sections there
 * flat that way (src/render/props/fenceFall.ts), and they stay down for the rest of the battle.
 *
 * Only a record: the fence stops and slows nobody (the rules never made it an obstacle: the border kit is scenery,
 * assets/props/border/README.md). Pure; no dice.
 *
 * @module
 */
import type { Battle } from './state';
import type { FrontSpec } from './frontFrame';
import { vehiclePlace } from './vehicles';

/** A crossing of the border fence: the point on the border's line (m, the area's frame), the game time, s, and the
 * heading the vehicle drove through it (rad, clockwise from north). */
export interface FenceBreak { x: number; y: number; t: number; heading: number }

/** The border's lines as the rules read them (FrontSpec `fence`). */
type Lines = readonly (readonly (readonly [number, number])[])[];

/** Where each running vehicle stood at the step's start, x then y (the battle's vehicles, then our front's tanks; NaN
 * where one was not on the map), and how many of each (kept between steps: no list is made in a step). */
let WAS = new Float64Array(0), VEHICLES = 0, OURS = 0;

/** Each border line's box, x0, y0, x1, y1 (kept by its lines, made once). */
const BOXES = new WeakMap<Lines, Float64Array>();

/** The places of battle `s`'s running vehicles noted at the step's start (watchFence then reads their moves). Nothing
 * on a front without the fence. */
export function noteFence(s: Battle, f: FrontSpec | undefined): void {
  if (!f?.fence || !s.front) return;
  const ours = s.front.ours, n = s.vehicles.length + ours.length;
  if (WAS.length < 2 * n) WAS = new Float64Array(2 * n + 64);
  VEHICLES = s.vehicles.length; OURS = ours.length;
  for (let i = 0; i < VEHICLES; i++) {
    const v = s.vehicles[i]!;
    if (v.hp <= 0 || v.along < 0) { WAS[2 * i] = NaN; continue; }
    const p = vehiclePlace(s, v);
    WAS[2 * i] = p.x; WAS[2 * i + 1] = p.y;
  }
  for (let i = 0; i < OURS; i++) {
    const t = ours[i]!, j = VEHICLES + i;
    if (t.hp <= 0 || (t.along !== undefined && t.along < 0)) { WAS[2 * j] = NaN; continue; }
    WAS[2 * j] = t.x; WAS[2 * j + 1] = t.y;
  }
}

/** Each running vehicle's move this step (from where noteFence found it) tested against the border's lines, and every
 * crossing kept in `s.fenceBreaks`. Nothing on a front without the fence. */
export function watchFence(s: Battle, f: FrontSpec | undefined): void {
  if (!f?.fence || !s.front) return;
  for (let i = 0; i < VEHICLES && i < s.vehicles.length; i++) {
    const v = s.vehicles[i]!;
    if (Number.isNaN(WAS[2 * i]!) || v.along < 0) continue;
    const p = vehiclePlace(s, v);
    crossAt(s, f.fence, WAS[2 * i]!, WAS[2 * i + 1]!, p.x, p.y);
  }
  const ours = s.front.ours;
  for (let i = 0; i < OURS && i < ours.length; i++) {
    const t = ours[i]!, j = VEHICLES + i;
    if (Number.isNaN(WAS[2 * j]!)) continue;
    crossAt(s, f.fence, WAS[2 * j]!, WAS[2 * j + 1]!, t.x, t.y);
  }
}

/** The move from (ax, ay) to (bx, by) tested against `lines`: where it crosses one, a break kept in battle `s`. */
function crossAt(s: Battle, lines: Lines, ax: number, ay: number, bx: number, by: number): void {
  if (ax === bx && ay === by) return;
  const boxes = boxesOf(lines);
  for (let l = 0; l < lines.length; l++) {
    if (Math.max(ax, bx) < boxes[4 * l]! || Math.min(ax, bx) > boxes[4 * l + 2]! || Math.max(ay, by) < boxes[4 * l + 1]! || Math.min(ay, by) > boxes[4 * l + 3]!) continue;
    const line = lines[l]!;
    for (let k = 1; k < line.length; k++) {
      const [px, py] = line[k - 1]!, [qx, qy] = line[k]!;
      const at = meetOf(ax, ay, bx, by, px, py, qx, qy);
      if (at < 0) continue;
      (s.fenceBreaks ??= []).push({ x: ax + (bx - ax) * at, y: ay + (by - ay) * at, t: s.time, heading: Math.atan2(bx - ax, by - ay) });
      return;
    }
  }
}

/** Where the move from a to b meets the segment p to q, as a share of the move (0 to 1), or -1 where it does not
 * (a move that only touches the segment's end, or runs along it, does not cross it). */
function meetOf(ax: number, ay: number, bx: number, by: number, px: number, py: number, qx: number, qy: number): number {
  const rx = bx - ax, ry = by - ay, sx = qx - px, sy = qy - py, d = rx * sy - ry * sx;
  if (d === 0) return -1;
  const t = ((px - ax) * sy - (py - ay) * sx) / d, u = ((px - ax) * ry - (py - ay) * rx) / d;
  return t >= 0 && t <= 1 && u >= 0 && u < 1 ? t : -1;
}

/** The boxes of `lines`, made once. */
function boxesOf(lines: Lines): Float64Array {
  let b = BOXES.get(lines);
  if (b) return b;
  b = new Float64Array(4 * lines.length);
  lines.forEach((line, l) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of line) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    b!.set([x0, y0, x1, y1], 4 * l);
  });
  BOXES.set(lines, b);
  return b;
}
