/**
 * What every part of one battle on the page may read (a video game): the battle and its table, the area, the view, the
 * clock, the camera, the page's gpu, and the few page values the parts change (the asset picked, and the HUD's staged
 * pictures). The parts take the narrow `Pick` of it they need.
 *
 * @module
 */
import type { Area } from '../area/area';
import type { Clock } from '../rules/clock';
import type { AssetSpec, Balance } from '../rules/spec';
import type { Battle } from '../rules/state';
import { isDown } from '../rules/refusal';
import type { View } from '../render/view';
import type { CameraState } from '../contract/snapshot';
import type { Gpu } from './gpu';
import type { StarView } from './hudCues';

/** The page values the battle's parts change: the asset picked (its card glows; the cursor ring is its), a loss shown
 * on it as if a pass were being drawn, and stars shown on the shelf's pennants in the model's place (the HUD's
 * pictures, window.__strike.stageForecast and stageStars), the mission's objectives shown done or not over the rules'
 * state or none drawn (stageObjectives), and the frames drawn so far (the frame loop counts them). */
export interface BattleUi { picked: number; stagedLoss: number | null; stagedStars: StarView[] | null; stagedObjectives?: boolean[] | null | false; frames: number }

/** One battle as its parts see it (all but `ui` fixed for the battle; the camera is moved in place). */
export interface BattleCtx {
  readonly battle: Battle;
  readonly table: Balance;
  readonly area: Area;
  readonly view: View;
  readonly clock: Clock;
  readonly camera: CameraState;
  readonly gpu: Gpu;
  readonly ui: BattleUi;
}

/** The ground as the marks and the orders project onto it: `view`'s projection, `area`'s height, the window's size. */
export const groundOf = (view: Pick<View, 'project'>, area: Pick<Area, 'heightAt'>) => ({ project: (p: { x: number; y: number; z: number }) => view.project(p), heightAt: (x: number, y: number) => area.heightAt(x, y), view: () => ({ w: innerWidth, h: innerHeight }) });

/** The ground (groundOf). */
export type Ground = ReturnType<typeof groundOf>;

/** The asset picked: the fleet's `ui.picked`-th, else its first, else the table's first. */
export const pickedAsset = ({ battle, table, ui }: Pick<BattleCtx, 'battle' | 'table' | 'ui'>): AssetSpec => battle.fleet[ui.picked] ?? battle.fleet[0] ?? table.assets[0]!;

/** The cards: the fleet, then the assets on their way (not to be picked until they arrive). */
export const cardsIn = (battle: Battle): AssetSpec[] => [...battle.fleet, ...battle.arriving.map(r => r.asset)];

/** Picks the fleet's asset `k` (not one shot down). */
export function pickIn({ battle, ui }: Pick<BattleCtx, 'battle' | 'ui'>, k: number): void {
  const a = battle.fleet[k];
  if (!a || isDown(battle, a)) return;
  ui.picked = k;
}
