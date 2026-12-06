/**
 * The sand table's mission flags (a video game's chapter screen): a pennant flag stuck in the relief where each mission
 * comes in, fanned out so every name reads (flagFan.ts), its pennant's painting, and each mission's roads to the
 * position and its opening camera.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { FAN, fanOut } from './flagFan';
import type { ChapterModel, MissionTile } from '../../game/outerModel';
import { openingCamera } from '../../game/opening';
import type { CameraState } from '../../contract/snapshot';
import { routesOf } from '../../rules/state';
import type { Balance } from '../../rules/spec';
import type { Mission } from '../../rules/mission';
import type { roadGraph } from '../../rules/roadGraph';
import { face, TYPEFACE, INK, paint, type Painted, type Pen } from './tableArt';
import type { Relief } from './relief';
import { ROUTES } from './chapterPlaces';

/** A mission's flag: its group (in the relief's frame), its pennant's painting, its pennant's middle (for the hit
 * area), its scale, and its roads to the position (in the relief's frame). */
export interface Flag { tile: MissionTile; group: THREE.Group; pennant: Painted; knob: THREE.Mesh; hit: THREE.Object3D; scale: number; roads: THREE.CatmullRomCurve3[]; camera: CameraState | null }

/** A pennant's painting: its number, its name, its stars; on blue, cerise or grey, a padlock while locked. */
export function drawPennant(p: Pen, t: MissionTile, picked: boolean): void {
  const ground = !t.isOpen ? '#6d6c63' : picked ? INK.cerise : INK.blue, ink = '#fbf6e6', h = p.h;
  p.ground(ground, 0.12, t.n + 3);
  p.text(`${t.n}`, h * 0.12, h * 0.52, h * 0.78, ink, TYPEFACE.num);
  p.text(t.name === `${t.n}` ? '' : t.name.toUpperCase(), h * 0.64, h * 0.31, h * 0.4, ink, TYPEFACE.name, 'left', { most: p.w - h * 0.74 });
  if (!t.isOpen) p.glyph('lock', h * 0.98, h * 0.73, h * 0.36, ink);
  else t.stars.forEach((s, k) => p.star(h * 0.82 + k * h * 0.44, h * 0.73, h * 0.17, s, picked ? '#fff3b0' : INK.gold, ink));
}

/** The missions' flags of model `m` stuck in `table` (the relief's frame), by the mission's id: each at its entry in
 * its balance (`balances`), with its roads to the position on the area's `graph` and its opening camera (`missions`). */
export function plantFlags(m: ChapterModel, balances: Map<string, Balance>, relief: Relief, graph: ReturnType<typeof roadGraph>, table: THREE.Group, missions: Readonly<Record<string, Mission>>): Map<string, Flag> {
  const flags = new Map<string, Flag>();
  // Where each stands: on the model, kept a pennant's width inside its edge (a site at the cut's edge, as SURF's on the
  // shore, stood half off it); how each stands: fanned out so every name reads (flagFan.ts).
  const sites = m.missions.flatMap(t => {
    const q = balances.get(t.id), at = t.entry ?? q?.entries[0];
    if (!at) return [];
    const where = relief.at(at[0], at[1]), inside = relief.w / 2 - 0.05, deep = relief.d / 2 - 0.04;
    where.x = Math.max(-inside, Math.min(inside, where.x)); where.z = Math.max(-deep, Math.min(deep, where.z));
    return [{ t, q, where }];
  });
  const stances = fanOut(sites.map(({ where }) => ({ x: where.x, z: where.z })));
  for (const [k, { t, q, where }] of sites.entries()) {
    const routes = q ? ROUTES.get(t.id) ?? ROUTES.set(t.id, routesOf(graph, q)).get(t.id)! : [], { side: sd, level } = stances[k]!;
    const h = FAN.pole + level * FAN.step;
    const group = new THREE.Group(), pennant = paint(512, 190, p => drawPennant(p, t, false));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, h, 6), new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 0.5 }));
    pole.position.y = h / 2; pole.castShadow = true;
    const cloth = face(0.26, 0.096, pennant.texture);
    (cloth.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    cloth.castShadow = true; cloth.position.set(sd * 0.134, h - 0.05, 0);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), new THREE.MeshStandardMaterial({ color: 0x1f6fd0, roughness: 0.35 }));
    knob.position.y = h;
    const hit = new THREE.Object3D(); hit.position.set(sd * 0.134, h - 0.05, 0);
    group.add(pole, cloth, knob, hit);
    group.position.copy(where);
    table.add(group);
    const roads = routes.map(r => new THREE.CatmullRomCurve3(r.pts.filter((_, k) => k % 2 === 0 || k === r.pts.length - 1).map(([x, y]) => relief.at(x, y, 0.006)), false, 'centripetal'));
    const camera = q && routes.length ? openingCamera(q, routes, missions[t.id]?.look?.camera) : null;
    flags.set(t.id, { tile: t, group, pennant, knob, hit, scale: 1, roads, camera });
  }
  return flags;
}
