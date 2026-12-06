/**
 * @module
 * A damaged building before its fall (collapse.ts): its staged bakes stood for the side the blow came from, posed at
 * their stage (damaged, burning), and their fire points burning.
 */

import * as THREE from 'three/webgpu';
import type { Footprint, HousePaint } from '../houses/houseTypes';
import type { FirePoint } from '../units/houseFlames';
import { ARCHETYPES, collapsePlan, type Archetype, type BakeSize } from './collapsePlan';
import { boneClip, pose } from './boneClip';
import { sideOf, stagedClipAt, type StagedBakes } from './stagedFalls';
import { prepareFrom, type Bakes } from './collapseBakes';
import { paintDown, stand, type Jobs } from './collapsePieces';
import { OFF, type CollapseLook, type Down } from './collapseShared';

/** The staged bakes' fire points: each its size, m, and whether it smoulders from damaged on (else it burns only once
 * its house burns). */
const FIRES = [{ name: 'fire_0', size: 9, smoulders: false }, { name: 'fire_1', size: 12, smoulders: false }, { name: 'fire_2', size: 10, smoulders: true }] as const;
/** A smouldering roof hole's size and strength. */
const SMOULDER = { size: 4.5, heat: 0.4 } as const;

/** A burning house's embers: how long they take to kindle, and to die out in its pile once it has fallen, s. */
export const EMBERS = { kindle: 2, die: 30 } as const;

/** A staged building's pieces stood for `house`, damaged by a blow at `hit`: each its archetype's staged bake for the
 * side the hit came from, made ready one a job (the house hidden with the first); false when the house is too small for
 * a bake (it stands, sooted, and is blown apart when it falls). */
export function placeStaged(down: Down, house: Footprint, hit: { x: number; y: number } | null, bakes: Bakes, staged: StagedBakes, look: CollapseLook, paint: HousePaint | null, jobs: Jobs): boolean {
  const base = house.ground?.min ?? house.base, sizes = Object.fromEntries(ARCHETYPES.map(n => [n, bakes[n].size])) as Record<Archetype, BakeSize>;
  const plan = collapsePlan(house, hit, sizes);
  if (!plan.length) return false;
  paintDown(down, plan, bakes, look, paint, base);
  for (const [k, p] of plan.entries()) {
    const size = bakes[p.archetype].size, bake = staged[p.archetype][sideOf(p, size, hit)];
    const job = () => {
      if (k === 0) jobs.hide();
      const ready = prepareFrom(bake, bakes.bones, look);
      stand(down, p, ready, size, base);
      const clipOf = (name: string) => bake.animations.find(c => c.name === name);
      const d = clipOf('damaged'), b = clipOf('burning');
      const piece = down.pieces[down.pieces.length - 1]!;
      if (d && b) piece.stages = { damaged: boneClip(ready.root, d), burning: boneClip(ready.root, b), posed: '' };
      piece.fires = FIRES.map(f => ready.root.getObjectByName(f.name)).filter((o): o is THREE.Object3D => !!o);
    };
    if (k === 0) jobs.soon(job); else jobs.later(job);
  }
  return true;
}

/** A staged building before its fall posed at `time`: its pieces at their stage's clip (only when that changes). */
export function poseStaged(down: Down, time: number): void {
  const first = down.pieces.find(p => p.stages), at = stagedClipAt(down.staged!, time, first?.stages?.damaged.duration ?? 0);
  // (Its broken insides glowing as it burns: collapsePaint.ts.)
  const heat = at.clip === 'burning' ? Math.min(1, at.t / EMBERS.kindle) : 0;
  down.paints?.forEach(p => { p.heat = heat; });
  for (const p of down.pieces) {
    if (!p.stages) continue;
    const clip = p.stages[at.clip], t = Math.min(at.t, clip.duration), key = `${at.clip}${t.toFixed(3)}`;
    if (key === p.stages.posed) continue;
    p.stages.posed = key;
    pose(clip, OFF.has('anim') ? 0 : t);
  }
}

/** A staged house's fire points burning at `time` into `out`: its roof hole smouldering once damaged, every opening
 * burning (kindling over EMBERS.kindle s) once it burns. */
export function firesOf(down: Down, time: number, out: FirePoint[]): void {
  const first = down.pieces.find(p => p.stages), at = stagedClipAt(down.staged!, time, first?.stages?.damaged.duration ?? 0);
  const burn = at.clip === 'burning' ? Math.min(1, at.t / EMBERS.kindle) : 0;
  for (const p of down.pieces) for (const o of p.fires ?? []) {
    const f = FIRES.find(q => q.name === o.name);
    const heat = Math.max(burn, f?.smoulders ? SMOULDER.heat : 0);
    if (!f || heat <= 0) continue;
    o.getWorldPosition(FIRE_AT);
    out.push({ x: FIRE_AT.x, y: FIRE_AT.y, z: FIRE_AT.z, size: burn > 0 ? f.size * (0.6 + 0.4 * burn) : SMOULDER.size, heat });
  }
}

/** A fire point's place, worked out in place. */
const FIRE_AT = new THREE.Vector3();
