/**
 * The battle's set-up on the page (a video game): its layer over the whole view, the battle laid over the mission's
 * area (its routes on the ground, the paratroopers' building places, the buildings its calls can bring down, a try-out's
 * start money), the models it draws with, and when the dive into it has landed.
 *
 * @module
 */
import { tableGround, type Area } from '../area/area';
import { structuresOf } from '../rules/buildings';
import { placesNear, PLACE_REACH } from '../rules/ground';
import { battleRoutes, frontOnGround, routesOnGround } from '../rules/mission';
import { newBattle, routesOf } from '../rules/state';
import type { Balance } from '../rules/spec';
import type { Battle } from '../rules/state';
import type { View } from '../render/view';
import { setHudAway } from '../ui/feedback';
import { loadHitVignette } from '../ui/hitVignette';
import { sharedShelf } from '../ui/shelf/shelf';
import { loadStopwatch } from '../ui/stopwatch';
import type { Play } from './outerLoop';
import { pageFlags } from './pageFlags';
import { graphOf } from './roadGraphs';
import { FADE_S } from './stage';
import { onStrike } from '../contract/events';

/** How long after the dive's fade should have ended the HUD waits for the view's `strike:landed` before arriving
 * anyway, ms. */
const LANDED_LATE_MS = 600;

/** The battle's layer over the whole view, with its overlay for the page's drawn marks; the HUD sent off its edges. */
export function battleLayers(): { root: HTMLElement; overlay: HTMLElement } {
  const root = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'battle' }));
  // (Over the whole view, letting presses through to the map: the stopwatch's outline masks it, src/ui/stopwatch.ts,
  // and a mask reaches its fixed layers only when it covers the view, Chrome's way; each layer keeps its own presses.)
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none';
  // (Each layer under it takes its presses as before: the property is inherited, so the layers are given it back, at no
  // weight, so any rule of their own still decides.)
  if (!document.getElementById('battle-presses')) document.head.append(Object.assign(document.createElement('style'), { id: 'battle-presses', textContent: ':where(.battle > *) { pointer-events: auto; }' }));
  // The HUD off its edges until the dive has landed (feedback.ts): it arrives then, not over the half-dived picture.
  setHudAway();
  const overlay = root.appendChild(Object.assign(document.createElement('div'), { className: 'overlay' }));
  return { root, overlay };
}

/** The battle of `play` laid over `table` on `area` (the table given the battle's spots and buildings, in place). */
export function layBattle(table: Balance, area: Area, play: Pick<Play, 'place' | 'seed'>): Battle {
  // The ground as the rules read it on the mission's table: its places and its open ground (src/area/area.ts).
  const patch = play.place?.patch ?? Object.keys(area.structures)[0] ?? '', ground = tableGround(area, patch);
  // The battle's building places for paratroopers: the table's houses near its own routes (src/rules/ground.ts).
  // (Each route with its climbs and its stretches under trees: src/rules/mission.ts routesOnGround.)
  // (Its waves' routes, then the detours round its destructible bridges: src/rules/bridges.ts.)
  const graph = graphOf(area.roads), routes = routesOnGround(battleRoutes(graph, routesOf(graph, table), table), table, ground);
  table.spots = placesNear(routes.slice(0, table.waveRoutes), ground.places, PLACE_REACH);
  // The battle's buildings, which its strikes can destroy: every building of the mission's patch (src/rules/buildings.ts).
  table.structures = table.buildings ? structuresOf(area.structures[patch] ?? [], table.buildings) : [];
  // A front mission's stretches, each given its land (src/rules/front.ts).
  frontOnGround(table, ground, graph);
  const battle = newBattle(routes, table, play.seed);
  // A try-out's start money, never the game's: `?cash=5000` on the page, or a preview copy that sets
  // window.__startCash (tools/previewCash.mjs), so every type can be bought in the first minutes.
  const cash = pageFlags().cash;
  if (cash > 0) battle.money = cash;
  return battle;
}

/** The models the battle draws with on `renderer`, one after the other: the stopwatch's (handed to the view for its
 * overlay: the view's warm-up draws it before play, src/ui/stopwatch.ts), the hit vignette's (beside the "!",
 * src/ui/hitVignette.ts), and the unit shelf's (src/ui/shelf/shelf.ts sharedShelf: its scene and picture made once a
 * page, its kinds the table's assets; the world's warm-up behind the table loads it first). */
export async function loadBattleModels(renderer: Parameters<typeof loadStopwatch>[0], table: Pick<Balance, 'assets'>) {
  const watchModel = await loadStopwatch(renderer);
  const vignetteFile = await loadHitVignette(renderer);
  const shelfModel = await sharedShelf(renderer, table.assets);
  return { watchModel, vignetteFile, shelfModel };
}

/** The dive landed: the view's `strike:landed` (Rendering's: the cross-fade over, or a battle without a dive drawn
 * once). (Its time over, LANDED_LATE_MS after the fade's end, it is taken as landed: a view that never tells it must
 * not keep the HUD away.) `isFromTable`: the battle opens from the sand table's last frame. */
export function landedOf(view: Pick<View, 'crossFade'>, isFromTable: boolean, signal: AbortSignal): Promise<void> {
  return new Promise<void>(r => {
    onStrike('strike:landed', () => r(), { once: true, signal });
    setTimeout(r, (isFromTable && view.crossFade ? FADE_S * 1000 : 0) + LANDED_LATE_MS);
  });
}
