/**
 * The battle's crossings made for the game drawn as bridges where they cross a river's course (in the strike video
 * game; the owner, 2026-12-13: the north bridge "need[s] to actually look like" a bridge over a river): a front's
 * crossing (src/rules/mission.ts `front.crossings`, a road the rules take as a bridge from the battle's start, never
 * built or dropped during it) over the Ulster is an engineers' panel bridge (bridgeKit.ts `truss`) on its line, its
 * approaches painted on to the line's ends. A crossing over no course (a lake's or the sea's, BRIDGE's pontoons at the
 * Herrenfähre, or a destructible bridge's detour, which carries its bridge's `upstream`) is left to the pontoons
 * (pontoons.ts). The picture only: the line and the rules' hooks are the mission's.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { paintWorldRoad, type RoadSeg } from '../ground/hardEdges';
import { buildBridge, deckHeight, type Deck } from './bridgeKit';
import { approaches, bridgeOver, cutUnder } from './riverBridges';
import { waterUnder, type RiverCourse } from '../ground/riverWater';
import type { HeightFn } from '../types';

/** A crossing as the snapshot gives it: its line, and the destructible bridge's middle upstream of it, if any. */
interface Crossing { line: readonly (readonly [number, number])[]; upstream?: readonly [number, number] }

/** A panel bridge's carriageway (one lane), and its approaches' half width, m. */
const LANE = 4.2, APPROACH = 2.4;

/** The crossings' bridges in `scene` over `courses` on the ground `groundAt`. `sync` each frame with the battle's crossings: it returns those left
 * to the pontoons (the same array while the crossings are the same). */
export function createCrossingBridges(scene: THREE.Scene, groundAt: HeightFn, courses: readonly RiverCourse[]) {
  const group = new THREE.Group();
  group.name = 'crossing bridges';
  scene.add(group);
  let seen: readonly Crossing[] | null = null, rest: readonly Crossing[] = [], decks: Deck[] = [];
  const build = (crossings: readonly Crossing[]) => {
    for (const o of [...group.children]) { group.remove(o); o.traverse(m => (m as THREE.Mesh).geometry?.dispose()); }
    const left: Crossing[] = [], cut: RoadSeg[] = [], add: RoadSeg[] = [];
    decks = [];
    for (const c of crossings) {
      const spec = c.upstream ? null : bridgeOver(c.line, courses, groundAt, LANE, 'truss');
      if (!spec) { left.push(c); continue; }
      const built = buildBridge(spec);
      group.add(built.group);
      decks.push(built.deck);
      cut.push(cutUnder(spec));
      add.push(...approaches(c.line, spec, APPROACH));
    }
    rest = left;
    paintWorldRoad('crossings', cut, add);
    waterUnder('crossings', decks);
  };
  return {
    group,
    /** The bridges' driving surface at (x, y), m, or null off them. */
    deckAt: (x: number, y: number) => (decks.length ? deckHeight(decks, x, y) : null),
    /** This frame's crossings (built when they change); those left to the pontoons. */
    sync(crossings: readonly Crossing[] | undefined): readonly Crossing[] | undefined {
      if (!crossings) { if (seen) build([]); seen = null; return crossings; }
      if (crossings !== seen) { seen = crossings; build(crossings); }
      return rest;
    },
  };
}
