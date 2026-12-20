/**
 * The table's draws joined to the world's own warm-up walk (in the strike video game; the owner, 2026-12-20: the load
 * faster). The world built behind the table is warmed twice: through the battle's chain (lookView.ts warmBehind) and
 * through the table's, its world pass, with the world on the table (worldLayer.ts warm): no fog, the static sun, the
 * table's renderer settings, so other node graphs and other pipelines. Run one after the other, the table's walk began
 * only once the battle's had ended, and the GPU's compiler then had the table's every pipeline to make with the page
 * idle, some 10 s of the load's tail on the RTX 5080. Two walks cannot run at once (each hides and shows the scene's
 * meshes), so the table lends its draw to the world's walk: each batch drawn through both chains in the same task.
 *
 * The table's screen joins (worldLayer.ts, `joinTableWarm`); the world's walk asks for its side (`tableWarmOf`), and
 * where there is none (no table, worlds off on the page, a world laid in already) walks the battle's chain alone and the
 * table walks its own at the lay-in, as before.
 *
 * @module
 */
import type { Sent } from './warmUp';
import type { TableWorld } from './tableWorld';

/** The table's side of one world's warm-up walk. */
export interface TableWarm {
  /** Before the walk: the world made ready for the table's camera (its woods' bands chosen for it, so the walk builds
   * the meshes the table will draw, not bands made afterwards). */
  prepare(): void;
  /** The batch shown drawn through the table's chain, the world on the table for it and put back as it was in the same
   * task; what it returns waits for the pipelines it asked for. */
  draw(): Promise<Sent>;
  /** The walk's share done, 0 to 1 (the table's loading share). */
  progress(share: number): void;
  /** The walk ended whole: the table walks no more of its own for this world. */
  done(): void;
  /** The walk ended, whole or stopped: what the side held freed. */
  free(): void;
}

/** Who gives a world's walk its table's side (none: no table joined). */
let joined: ((world: TableWorld) => TableWarm | null) | null = null;

/** The table's screen joins the worlds' walks with `side` (null for a world it will walk itself); returns its leaving. */
export function joinTableWarm(side: (world: TableWorld) => TableWarm | null): () => void {
  joined = side;
  return () => { if (joined === side) joined = null; };
}

/** The table's side for world `world`'s walk, or null (the battle's chain walked alone). */
export function tableWarmOf(world: TableWorld): TableWarm | null {
  return joined?.(world) ?? null;
}
