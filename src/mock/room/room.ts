/**
 * MOCK (a video game's chapter screen; not for main): the map room. The bunker holds one sand table per chapter, side
 * by side under their own lamps, a stencilled board on the wall above each. The chapter being played is the full
 * table (src/ui/table); the others are far tables, relief and paint only:
 *   - open: painted, its lamp lit;
 *   - locked: unpainted plaster, its lamp off, the board's padlock and the stars still needed;
 *   - to come (no area yet): a dust sheet over the frame, a padlock.
 * `unlock(k, t)` plays a chapter opening in the room: its lamp warms, the paint sweeps across the plaster (the same
 * sweep is the load's progress when a table's terrain has to be built), the board's padlock goes.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { color, mix, mx_noise_float, texture, uniform, uv, vec2 } from 'three/tsl';
import type { Balance } from '../../rules/battle';
import { positionsOf } from '../../rules/battle';
import type { Chapter } from '../../rules/chapter';
import { missionBalance, type Mission } from '../../rules/mission';
import { box, face, FACE, INK, paint, type Painted } from '../../ui/table/tableArt';
import { makeRelief } from '../../ui/table/relief';
import { TABLE } from '../../ui/table/tableScene';

/** The tables' spacing along the room, m. */
export const SPACING = 4.5;
const PLASTER = 0xc6c0b2, LAMP_ON = new THREE.Color(4, 3.6, 3), LAMP_OFF = new THREE.Color(0.05, 0.045, 0.04);

/** A chapter's place in the room: its chapter (none: to come), what the player has toward it. */
export interface RoomSeat { chapter?: Chapter; name: string; n: number; state: 'open' | 'locked' | 'coming'; stars?: number; need?: number }

interface Far { seat: RoomSeat; x: number; spot?: THREE.SpotLight; bulb?: THREE.MeshBasicMaterial; edge?: { value: number }; board: Painted; unlockAt: number }

/** The board above a table: the chapter's number and name; locked, a padlock and the stars got of those needed. */
function drawBoard(p: import('../../ui/table/tableArt').Pen, s: RoomSeat, open: boolean): void {
  p.fill('#4c5136').grain(0.1, s.n + 2);
  p.g.strokeStyle = '#2a2c22'; p.g.lineWidth = 14; p.g.strokeRect(7, 7, p.w - 14, p.h - 14);
  const ink = open ? INK.light : 'rgba(235,230,208,.55)';
  p.text(`${s.n}`, 70, p.h / 2 + 6, 150, ink, FACE.num, 'center');
  p.text(s.state === 'coming' ? '' : s.name, 150, p.h / 2 + 4, 120, ink, FACE.name, 'left', { most: open ? p.w - 190 : p.w - 520 });
  if (open) return;
  p.glyph('lock', p.w - (s.state === 'coming' ? 110 : 400), p.h / 2, 120, INK.red);
  if (s.state === 'locked' && s.need) {
    p.star(p.w - 300, p.h / 2, 46, true, INK.gold);
    p.text(`${s.stars ?? 0}/${s.need}`, p.w - 40, p.h / 2 + 6, 120, INK.light, FACE.num, 'right');
  }
}

/** A plain table's wood, legs and plinth at `x`. */
function frame(x: number): THREE.Group {
  const g = new THREE.Group(), top = box(TABLE.w, 0.08, TABLE.d, 0x6a4a2c, { rough: 0.65, r: 0.012 });
  top.position.set(0, TABLE.top - 0.04, 0.02);
  g.add(top);
  for (const [lx, lz] of [[-1.7, -0.95], [1.7, -0.95], [-1.7, 1.0], [1.7, 1.0]] as const) { const leg = box(0.09, TABLE.top - 0.08, 0.09, 0x3c2a18); leg.position.set(lx, (TABLE.top - 0.08) / 2, lz); g.add(leg); }
  g.position.x = x;
  return g;
}

/** A dust sheet over a table that has no area yet: a lumpy cloth, its edges falling to the wood. */
function dustSheet(seed: number): THREE.Mesh {
  const w = TABLE.relief + 0.3, d = 1.35, geo = new THREE.PlaneGeometry(w, d, 90, 48);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const lumps = Array.from({ length: 7 }, (_, k) => [Math.sin(seed * 7.1 + k * 2.3) * w * 0.38, Math.cos(seed * 3.7 + k * 1.9) * d * 0.32, 0.08 + 0.09 * ((k * 37 + seed * 11) % 5) / 5, 0.18 + 0.12 * (k % 3)] as const);
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k), edge = Math.min(1, Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)) / 0.18);
    let y = 0.035;
    for (const [lx, lz, h, r] of lumps) y += h * Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / (r * r));
    pos.setY(k, y * edge * edge * (3 - 2 * edge) + 0.004);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb9b09c, roughness: 1 }));
  m.receiveShadow = true;
  return m;
}

/** The room round the full table: the other chapters' tables in `seats` (the first is the full table's, drawn by
 * itself), their lamps and boards, the longer floor and wall. Returns the room's frame update and its unlock. */
export async function addRoom(scene: THREE.Scene, seats: RoomSeat[], b: Balance, missions: Readonly<Record<string, Mission>>) {
  const span = SPACING * seats.length + 8, concrete = new THREE.MeshStandardMaterial({ color: 0x3a3b35, roughness: 1 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span, 26), concrete), wall = new THREE.Mesh(new THREE.PlaneGeometry(span, 8), concrete);
  floor.rotation.x = -Math.PI / 2; floor.position.set(span / 2 - 6, -0.002, 4); floor.receiveShadow = true;
  wall.position.set(span / 2 - 6, 4, -3.31);
  scene.add(floor, wall);
  scene.fog = new THREE.Fog(0x07080a, 16, 42);
  // The room's own dim light (a bunker's ceiling tubes, low), so a table whose lamp is off still reads as plaster.
  scene.add(new THREE.HemisphereLight(0xd8e0e8, 0x2a2218, 0.55));
  const fars: Far[] = [];
  for (let k = 0; k < seats.length; k++) {
    const s = seats[k]!, x = k * SPACING, open = s.state === 'open';
    const board = paint(1600, 300, p => drawBoard(p, s, open || k === 0)), plate = box(3.0, 0.58, 0.04, 0x4c5136, { rough: 0.7, metal: 0.25, r: 0.01 }), front = face(2.94, 0.55, board.texture);
    plate.position.set(x, 3.05, -3.27); front.position.set(x, 3.05, -3.245);
    scene.add(plate, front);
    // Each board's own small light, so even a locked table's name is read from the room.
    const boardLight = new THREE.SpotLight(0xfff1dc, k === 0 || open ? 6 : 2.2, 6, 0.5, 0.8, 1.5);
    boardLight.position.set(x, 4.3, -1.6); boardLight.target.position.set(x, 3.05, -3.3);
    scene.add(boardLight, boardLight.target);
    if (k === 0) { fars.push({ seat: s, x, board, unlockAt: -1 }); continue; }
    scene.add(frame(x));
    const plinth = box(TABLE.relief + 0.08, 0.03, 1.1, 0x1d1c19, { r: 0.006 });
    plinth.position.set(x, TABLE.top + 0.015, TABLE.reliefZ);
    scene.add(plinth);
    const far: Far = { seat: s, x, board, unlockAt: -1 };
    if (s.chapter) {
      const c = s.chapter, places: [number, number][] = c.missions.flatMap(id => { const m = missions[id]; if (!m) return []; const q = missionBalance(b, m, [], c.offers); return [...q.entries, ...positionsOf(q).map(p => [p.x, p.y] as [number, number])]; });
      const relief = await makeRelief(c.area, places, TABLE.relief, 0x5a5548);
      // The paint sweeps in across the plaster from the left: `edge` 0 all plaster, 1.3 all paint.
      const map = (relief.mesh.material as THREE.MeshStandardMaterial).map!, edge = uniform(open ? 1.3 : -0.4, 'float');
      const at = uv().x.mul(0.85).add(uv().y.mul(0.15)).add(mx_noise_float(uv().mul(vec2(14, 7))).mul(0.07));
      const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
      mat.colorNode = mix(color(PLASTER), texture(map).rgb, edge.sub(at).div(0.05).clamp(0, 1));
      relief.mesh.material = mat;
      // A far table takes and casts no shadow (cheap; and the full table's lamp would speckle it).
      relief.mesh.castShadow = relief.mesh.receiveShadow = false;
      const t = new THREE.Group(); t.position.set(x, TABLE.top + 0.03, TABLE.reliefZ); t.add(relief.mesh);
      plinth.scale.z = (relief.d + 0.08) / 1.1;
      scene.add(t);
      far.edge = edge;
    } else {
      const sheet = dustSheet(k); sheet.position.set(x, TABLE.top, TABLE.reliefZ + 0.05); scene.add(sheet);
    }
    if (s.state !== 'coming') {
      const lamp = new THREE.Group(), shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x1c2a1e, roughness: 0.6, side: THREE.DoubleSide }));
      const bulb = new THREE.MeshBasicMaterial({ color: open ? LAMP_ON.clone() : LAMP_OFF.clone(), toneMapped: false }), bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), bulb);
      const spot = new THREE.SpotLight(0xfff1dc, open ? 40 : 0, 9, 0.8, 0.55, 1.6);
      lamp.position.set(x, 4.6, 0.1); shade.position.y = -1.5; bulbMesh.position.y = -1.56; spot.position.y = -1.58; spot.target.position.set(0, -4, 0.05);
      lamp.add(shade, bulbMesh, spot, spot.target);
      scene.add(lamp);
      far.spot = spot; far.bulb = bulb;
    }
    fars.push(far);
  }
  return {
    /** Plays chapter `k`'s opening from time `t`, s. */
    unlock(k: number, t: number) { const f = fars[k]; if (f && f.seat.state === 'locked') f.unlockAt = t; },
    update(t: number) {
      for (const f of fars) {
        if (f.unlockAt < 0) continue;
        const u = t - f.unlockAt;
        // The lamp warms (a tungsten bulb's red first), with a stutter as it catches; then the paint; then the board.
        const warm = Math.min(1, Math.max(0, u / 1.1)), stutter = u < 0.45 ? (Math.sin(u * 60) > 0.2 ? 1 : 0.35) : 1;
        if (f.spot) f.spot.intensity = 40 * warm * warm * stutter;
        f.bulb?.color.setRGB(0.05 + 3.95 * warm * stutter, 0.045 + 3.55 * warm ** 1.8 * stutter, 0.04 + 2.96 * warm ** 2.6 * stutter);
        if (f.edge) f.edge.value = -0.4 + 1.7 * Math.min(1, Math.max(0, (u - 0.9) / 1.5));
        if (u > 2.5 && f.seat.state === 'locked') { f.seat = { ...f.seat, state: 'open' }; f.board.redraw(p => drawBoard(p, f.seat, true)); }
      }
    },
  };
}
