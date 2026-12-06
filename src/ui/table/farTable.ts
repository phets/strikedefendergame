/**
 * The map room's far tables (a video game's chapter screen): a locked chapter's relief, made and set exactly as its
 * chapter's table's, plaster under its dust sheet and its paint swept in by its unlocking; or a sheet over a lump for a
 * chapter to come; each on its plinth.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { color, mix, mx_noise_float, texture, uniform, uv, vec2 } from 'three/tsl';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { Balance } from '../../rules/spec';
import type { Mission } from '../../rules/mission';
import { SWEEP } from './buildSweep';
import { bakedLook, bakedUv, makeRelief } from './relief';
import { box } from './tableArt';
import { chapterPlaces } from './chapterPlaces';
import { TABLE } from './tableScene';
import { PLASTER } from './roomMaterials';
import { dustSheet, type Built } from './roomSeat';

/** A locked table's paint's tone (the bake is brighter than the room's paint: buildSweep.ts SWEEP.paint, the open
 * tables'). */
const FAR_TABLE = { paint: SWEEP.paint } as const;

/** A locked or coming seat's table: a locked chapter's relief, made and set exactly as its chapter's table's (the same
 * size, place and heights: tableScene.ts buildTable), plaster under its sheet, the paint swept in by its unlocking; or
 * a sheet over a lump for a chapter to come, or (`isLump`) for any seat until its own is made. */
export async function farTable(seatBuilt: Built, missions: Readonly<Record<string, Mission>>, balance: Balance, ktx2: KTX2Loader, isLump = false): Promise<void> {
  // (Its lump taken off first, where one stood in for it.)
  seatBuilt.far.clear();
  seatBuilt.sheet = null;
  const t = new THREE.Group();
  t.position.set(0, TABLE.top + 0.03, TABLE.reliefZ);
  if (seatBuilt.seat.chapter && !isLump) {
    const c = seatBuilt.seat.chapter, relief = await makeRelief(c.area, chapterPlaces(c, missions, balance), TABLE.relief, 0x5a5548);
    // Plaster to paint, swept from the west along a brushed edge: `edge` below the sheet's start all plaster, 1.3 all paint.
    const map = (relief.mesh.material as THREE.MeshStandardMaterial).map!, edge = uniform(seatBuilt.seat.state === 'open' ? 1.3 : -0.4, 'float');
    const at = uv().x.mul(0.85).add(uv().y.mul(0.15)).add(mx_noise_float(uv().mul(vec2(14, 7))).mul(0.07));
    const material = new THREE.MeshStandardNodeMaterial({ roughness: SWEEP.dry, metalness: 0 });
    // Its paint: the area's baked look where it has one (the world as the battle draws it, the main table's look),
    // its cut read off the whole area's picture; else the relief's own painted map.
    const baked = await bakedLook(c.area, ktx2);
    const paint = baked ? (() => { const u = bakedUv(baked, relief.cut); return texture(baked.map, uv().mul(vec2(...u.scale)).add(vec2(...u.offset))); })() : texture(map);
    if (baked) map.dispose();
    // (The bake is an unlit picture, brighter than the room's paint: toned down, so the lamp's pool and its falloff
    // read across it as across the wood, not a flat print on the desk.)
    material.colorNode = mix(color(PLASTER), paint.rgb.mul(baked ? baked.paint : FAR_TABLE.paint), edge.sub(at).div(0.05).clamp(0, 1));
    (relief.mesh.material as THREE.Material).dispose();
    relief.mesh.material = material;
    t.add(relief.mesh);
    seatBuilt.far.add(reliefPlinth(relief.d), t);
    seatBuilt.relief = relief; seatBuilt.edge = edge;
    seatBuilt.sheet = dustSheet(relief, seatBuilt.seat.n); t.add(seatBuilt.sheet);
  } else {
    seatBuilt.sheet = dustSheet(null, seatBuilt.seat.n);
    t.add(seatBuilt.sheet);
    seatBuilt.far.add(reliefPlinth(1.05), t);
  }
}

/** The plinth under a relief `d` m deep, as the chapter's table has it (tableScene.ts buildTable). */
function reliefPlinth(d: number): THREE.Mesh {
  const plinth = box(TABLE.relief + 0.08, 0.03, d + 0.08, 0x1d1c19, { r: 0.006 });
  plinth.position.set(0, TABLE.top + 0.015, TABLE.reliefZ);
  return plinth;
}
