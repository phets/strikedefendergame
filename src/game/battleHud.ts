/**
 * The battle's HUD (a video game): the unit shelf with its cards and store (src/ui/shelf/shelf.ts), the next wave's
 * board standing in the world (src/ui/waveSign.ts), the graphics panel and its stats overlay, the pause panel, the
 * stopwatch (src/ui/stopwatch.ts) and the feedback's motions (src/ui/feedback.ts); mounted once a battle, its every
 * listener on the battle's signal, and brought up to date each frame from the HUD's model.
 *
 * @module
 */
import { callEarly } from '../rules/earlyCall';
import { buy, shopOf } from '../rules/shop';
import { isLost } from '../rules/refusal';
import { rearmOf } from '../rules/rearm';
import type { AssetSpec, Balance } from '../rules/spec';
import { loadGraphics, saveGraphics } from '../render/look/graphicsSettings';
import type { createAudio } from '../audio/audio';
import { feedback } from '../ui/feedback';
import { graphicsPanel } from '../ui/graphicsPanel';
import type { hitVignette } from '../ui/hitVignette';
import { pausePanel } from '../ui/pausePanel';
import { unitShelf, type ShelfModel } from '../ui/shelf/shelf';
import { statsOverlay } from '../ui/statsOverlay';
import { stopwatch, type loadStopwatch } from '../ui/stopwatch';
import type { Kind } from '../ui/waveFace';
import { signParts, waveSign } from '../ui/waveSign';
import type { BattleCtx } from './battleCtx';
import { cuesOf } from './hudCues';
import type { HudModel } from './hudModel';
import { pauseActionsOf } from './pauseMenu';
import type { Play } from './outerLoop';

/** The armoured infantry carriers among the vehicle types (drawn on the wave's board with the infantry's cross). */
const MECH: readonly string[] = ['btr60', 'btr70', 'btr80', 'bmp1', 'bmp2'];

/** Each vehicle type's kind on the wave's board: its air defence's, or an armoured infantry carrier's (MECH); the rest
 * are armour, left out. */
export const boardKinds = (types: Balance['types']): Record<string, Kind> => Object.fromEntries(Object.entries(types).flatMap(([id, t]): [string, Kind][] => (t.aa ? [[id, t.aa.kind]] : MECH.includes(id) ? [[id, 'mech']] : []))) as Record<string, Kind>;

/** What the HUD is mounted with: the battle's layer and the stopwatch's host, the shelf's and the stopwatch's models
 * (the watch left out of the picture with `?nowatch`), the hit vignette (laid in the view's overlay), the page's sound,
 * the play's way to leave, the cards (the fleet, then the assets on their way), how a card is picked, and the battle's
 * signal. */
interface HudParts {
  root: HTMLElement;
  status: HTMLElement;
  shelfModel: ShelfModel;
  watchModel: Awaited<ReturnType<typeof loadStopwatch>>;
  hasWatch: boolean;
  vignette: ReturnType<typeof hitVignette>;
  audio: ReturnType<typeof createAudio>;
  leave: Play['leave'];
  cardsOf(): AssetSpec[];
  pickAsset(k: number): void;
  signal: AbortSignal;
}

/** The HUD of the battle `ctx`, mounted with `parts`: its wave board, stopwatch, stats overlay and motions, and its
 * frame's `update` from the HUD's model. */
export async function mountHud(ctx: Pick<BattleCtx, 'battle' | 'table' | 'view' | 'clock' | 'gpu' | 'ui'>, parts: HudParts) {
  const { battle, table, view, clock, ui } = ctx, { root, status, shelfModel, watchModel, hasWatch, vignette, audio, cardsOf, pickAsset, signal } = parts;
  const canvas = ctx.gpu.canvas;
  // The shelf's host outside the battle's layers, as the watch's: they are masked by the watch's outline, and its presses
  // must not be.
  const shelfHost = document.body.appendChild(document.createElement('div'));
  // The next wave's sign standing in the world where the view takes props (src/ui/waveSign.ts): its gold strip calls
  // the wave early (paused too); the page's drawn board otherwise.
  // (Each type's kind on the board: its air defence's, or an armoured infantry carrier's, MECH; the rest armour.)
  const kinds = boardKinds(table.types);
  const boardParts = view.props ? await signParts() : null;
  const waveBoard = boardParts && view.props ? waveSign(boardParts, view.props, view.overlay, kinds, shelfHost, () => { callEarly(battle, table); }, signal) : null;
  signal.addEventListener('abort', () => waveBoard?.dispose());
  // The store, opened from an empty stand: an item bought is on its way (the rules take the purchase).
  const storeItems = shopOf(table).flatMap(i => { const a = table.assets.find(q => q.id === i.asset); return a ? [{ id: i.id, asset: a, price: i.price }] : []; });
  // (Time stands still while the store is open, the safer default: a choice for the owner. Closed, as it was.)
  let wasPaused = false;
  const onStore = (isOpen: boolean) => { if (isOpen) { wasPaused = clock.isPaused; clock.isPaused = true; } else if (!wasPaused && !isLost(battle)) clock.isPaused = false; };
  const list = unitShelf(shelfModel, shelfHost, cardsOf(), pickAsset, { items: storeItems, buy: id => { buy(battle, id); }, onOpen: onStore }, signal);
  // The picture's own controls (the look view's aircraft window) pick as the cards do.
  view.listen?.({ pickAsset });
  /** The fleet's ids as the cards were last made: made again when it changes. */
  let cardsKey = '';
  // (The money and the mission's stars are the shelf's ends, src/ui/shelf/shelfEnds.ts: the shelf is the whole HUD
  // apart from the watch, the owner's brief of 2026-11-28. The kit's counter and objectives card are no longer shown.)
  // The pause panel (sound, picture, leave or go on): opened by the clock's menu cap or Escape, never by a plain pause.
  // Set up after the orders: both take Escape in the capture phase, and a drag's Escape must cancel the drag first.
  // The graphics panel (G, src/ui/graphicsPanel.ts) and the stats overlay it turns on (src/ui/statsOverlay.ts): the
  // player's settings put into the picture at once and kept in this browser; set up before the pause panel, so its
  // Escape closes the graphics panel only.
  const kept = loadGraphics(), stats = statsOverlay(root);
  stats.show(kept.stats);
  let pausedBefore = false;
  const keep = () => saveGraphics({ rung: view.graphics?.get() ?? kept.rung, stats: stats.isShown });
  graphicsPanel({
    get: () => view.graphics?.get() ?? kept.rung,
    // (What is asked for kept at once: the view holds its old settings until the new ones' pipelines are built.)
    set: r => { const done = view.graphics?.set(r); saveGraphics({ rung: r, stats: stats.isShown }); return done; },
    stats: () => stats.isShown,
    setStats: on => { stats.show(on); keep(); },
    live: () => { const f = view.graphics?.frameStats(); return { gpuMs: f?.gpuMs ?? null, cpuMs: f?.cpuMs ?? 0, w: canvas.width, h: canvas.height }; },
    hold: () => { pausedBefore = clock.isPaused; clock.isPaused = true; },
    release: () => { clock.isPaused = pausedBefore; },
  }, root, signal);
  const panel = pausePanel(pauseActionsOf(audio, clock, parts.leave), root, signal);
  // The time-keeping: the stopwatch in the view's top-right corner (src/ui/stopwatch.ts), for the clock plate and the
  // wave's strip; in the view's overlay where it has one.
  const watch = stopwatch(watchModel, status, clock, () => panel.toggle(), signal, [root]);
  if (view.overlay && hasWatch) watch.attach(view.overlay);
  if (view.overlay) vignette.attach(view.overlay);
  if (view.overlay) list.attach(view.overlay);
  signal.addEventListener('abort', () => { list.dispose(); shelfHost.remove(); });
  signal.addEventListener('abort', () => watch.dispose());
  /** The feedback's motions: the last frame's model, the assets seen ready in this mission; a sum's chit starts where
   * the newest money was made, if that is in view. */
  let lastHud: HudModel | null = null;
  const met = new Set<string>();
  const motions = feedback(root);
  return {
    waveBoard, watch, stats, motions,
    /** The HUD brought up to date from this frame's model `hud`. */
    update(hud: HudModel): void {
      const cards = cardsOf(), key = cards.map(a => a.id).join(' ') + ` ${battle.arriving.length}`;
      if (key !== cardsKey) { cardsKey = key; list.rebuild(cards); if (ui.picked >= battle.fleet.length) ui.picked = 0; }
      if (ui.stagedStars) Object.assign(hud, { stars: ui.stagedStars });
      list.update(hud.assets, { money: hud.money, stars: hud.stars, shop: hud.shop, turnarounds: cardsOf().map(a => (battle.fleet.includes(a) ? rearmOf(battle, a) : undefined)), stands: table.fleet?.stands });
      // No words: the time, a pause sign, the speed.
      watch.update(battle.time, isLost(battle), hud);
      panel.update(clock.isPaused);
      // The moments the HUD answers with a motion (src/game/hudCues.ts), played once each.
      motions.play(cuesOf(lastHud, hud, met));
      lastHud = hud;
    },
  };
}
