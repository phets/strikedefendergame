/**
 * A house's damage stages short of its fall (in the strike video game; the owner, 2026-12-02: "We ideally need building
 * to get damaged in stages and have parts of them crumble before they collapse completely"): the rules' stages of each
 * building (src/rules/buildings.ts stageOf: damaged, burning), drawn on the standing house until it falls.
 *
 * - **Damaged:** its walls and roof sooted in patches, a charred black patch on its roof (houseMaterial.ts), spreading
 *   over DAMAGED.spread s from the stage's time.
 * - **Burning:** more soot, its windows lit orange by the fire inside, flickering, and a black column of smoke from its
 *   roof with the fire's glow at its foot (smoke.ts's burning signal), the nearest BURNING.most of them.
 *
 * All of it from the stage's own time in the battle (a replay, a scrub and a restored black box draw the same); a house
 * fallen is the collapses' (collapse.ts), and drops its stage here. 3D Models' staged bakes (damaged, burning, collapse
 * clips) replace the soot's stand-in for the crumbling once they land.
 *
 * @module
 */
import type { Signal } from '../units/smoke';

/** A building's stage as the picture is handed it (Snapshot.staged): its index in the area's buildings, the stage, when
 * it was reached (game time, s) and the point of the blow that brought it there (m; null: worn down by fire). */
export interface StagePose { index: number; stage: 'damaged' | 'burning'; t: number; x: number | null; y: number | null }

/** The soot a stage leaves (0 to 1) and how long it takes to spread, s; the burning stage's heat in the windows. */
const DAMAGED = { soot: 0.55, spread: 1.5 } as const;
const BURNING = { soot: 0.9, heat: 1, kindle: 2, most: 8, colour: [0.045, 0.04, 0.035], size: 0.7, density: 1.15 } as const;

/** What the stages need of the scene: a house's damage set (its soot and heat, 0 to 1; false when it is not drawn
 * here), and where a house stands and its roof's top over the ground (null: not drawn here). */
export interface StageScene { damage(index: number, soot: number, heat: number): boolean; houseAt(index: number): { x: number; y: number; roof: number } | null;
  /** Whether the house burns in its own flames (houseFlames.ts: its staged bake's openings), so its smoke's foot has no
   * glow of its own. */
  hasFlames?(index: number): boolean }

/** The damage stages, kept from frame to frame (the houses set, so each is cleared once it drops out). */
export function houseStages(scene: StageScene) {
  const shown = new Set<number>(), signals: Signal[] = [], burning: { s: Signal; d: number }[] = [];
  return {
    /** The burning houses' smoke columns this frame (for the smoke layer). */
    signals: signals as readonly Signal[],
    /** Each frame: the snapshot's stages, the buildings fallen (theirs is the collapse's), the battle's time and the
     * camera's ground point (the nearest burning houses smoke). */
    sync(staged: readonly StagePose[], fallen: ReadonlySet<number>, time: number, eye: { x: number; y: number }): void {
      const now = new Set<number>();
      burning.length = 0;
      for (const st of staged) {
        if (fallen.has(st.index) || time < st.t) continue;
        const { soot, heat } = stageLook(st, time);
        if (!scene.damage(st.index, soot, heat)) continue;
        now.add(st.index);
        if (st.stage !== 'burning') continue;
        const at = scene.houseAt(st.index);
        if (at) burning.push({ s: { x: at.x, y: at.y, z: at.roof, colour: BURNING.colour, size: BURNING.size * Math.min(1, 0.3 + heat), density: BURNING.density, isBurning: !scene.hasFlames?.(st.index) }, d: Math.hypot(at.x - eye.x, at.y - eye.y) });
      }
      // (A house no longer staged, fallen or a new battle: clean again.)
      for (const k of shown) if (!now.has(k)) scene.damage(k, 0, 0);
      shown.clear();
      for (const k of now) shown.add(k);
      burning.sort((a, b) => a.d - b.d);
      signals.length = 0;
      for (const b of burning.slice(0, BURNING.most)) signals.push(b.s);
    },
  };
}

/** A stage's soot and heat at `time`: the soot spreading from its time, the fire kindling. */
export function stageLook(st: StagePose, time: number): { soot: number; heat: number } {
  const age = Math.max(0, time - st.t);
  if (st.stage === 'damaged') return { soot: DAMAGED.soot * Math.min(1, age / DAMAGED.spread), heat: 0 };
  const k = Math.min(1, age / BURNING.kindle);
  return { soot: DAMAGED.soot + (BURNING.soot - DAMAGED.soot) * k, heat: BURNING.heat * k };
}
