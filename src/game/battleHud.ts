/**
 * The battle's HUD (a video game): the unit shelf with its cards and store (src/ui/shelf/shelf.ts), the next wave's
 * board standing in the world (src/ui/waveSign.ts), the graphics and their stats overlay, the ESC menu, the
 * stopwatch (src/ui/stopwatch.ts) and the feedback's motions (src/ui/feedback.ts): one list of
 * panels (HUD_PANELS, src/ui/panels.ts), mounted once a battle in its order, their every listener on the battle's
 * signal, and brought up to date each frame from the HUD's model. A new panel is one entry.
 *
 * @module
 */
import { callEarly } from '../rules/earlyCall';
import { buy, shopOf } from '../rules/shop';
import { isLost } from '../rules/refusal';
import { rearmOf } from '../rules/rearm';
import { cooldownOf } from '../rules/cooldown';
import type { AssetSpec, Balance } from '../rules/spec';
import { loadGraphics, saveGraphics } from '../render/core/graphicsSettings';
import type { createAudio } from '../audio/audio';
import { mountFeedback } from '../ui/feedback';
import { mountUnitShelf, type ShelfModel } from '../ui/shelf/shelf';
import { mountStatsOverlay } from '../ui/statsOverlay';
import { mountStopwatch, type loadStopwatch } from '../ui/stopwatch';
import type { Kind } from '../ui/waveFace';
import { signParts, mountWaveSign } from '../ui/waveSign';
import type { BattleCtx } from './battleCtx';
import { cuesOf } from './hudCues';
import type { HudModel } from './hudModel';
import { pauseActionsOf } from './pauseMenu';
import type { Play } from './outerLoop';
import type { PanelList } from '../ui/panels';
import { mountBoard } from '../ui/board/boardPanels';
import { mountEscMenu } from '../ui/board/escMenu';
import type { Whiteboard } from '../ui/board/whiteboard';
import type { GraphicsActions } from '../ui/board/boardKeys';
import { mmssRound } from '../ui/timeText';
import { desktopQuit } from './desktop';

/** The armoured infantry carriers among the vehicle types (drawn on the wave's board with the infantry's cross). */
const MECH: readonly string[] = ['btr60', 'btr70', 'btr80', 'bmp1', 'bmp2'];

/** Each vehicle type's kind on the wave's board: its air defence's, or an armoured infantry carrier's (MECH); the rest
 * are armour, left out. */
export const boardKinds = (types: Balance['types']): Record<string, Kind> => Object.fromEntries(Object.entries(types).flatMap(([id, t]): [string, Kind][] => (t.aa ? [[id, t.aa.kind]] : MECH.includes(id) ? [[id, 'mech']] : []))) as Record<string, Kind>;

/** What the HUD is mounted with: the battle's parts, its layer and the stopwatch's host, the shelf's and the
 * stopwatch's models (the watch left out of the picture with `?nowatch`), the page's sound, the play's way to leave, the cards (the fleet, then the assets on their way), how a card is picked,
 * the battle's signal, and the shelf's host (outside the battle's layers, as the watch's: they are masked by the
 * watch's outline, and its presses must not be). */
interface HudMount extends Pick<BattleCtx, 'battle' | 'table' | 'view' | 'clock' | 'gpu' | 'ui' | 'camera'> {
  root: HTMLElement;
  status: HTMLElement;
  shelfHost: HTMLElement;
  shelfModel: ShelfModel;
  watchModel: Awaited<ReturnType<typeof loadStopwatch>>;
  hasWatch: boolean;
  audio: ReturnType<typeof createAudio>;
  leave: Play['leave'];
  /** The mission's name (the ESC list's head line), and RESET PROGRESS (src/game/outerLoop.ts resetProgress). */
  missionName: string;
  reset(): void;
  cardsOf(): AssetSpec[];
  pickAsset(k: number): void;
  signal: AbortSignal;
}

/** The HUD's panels, by their entry's id: what each hands the others and the page. */
interface HudPanels {
  board: ReturnType<typeof mountWaveSign> | null;
  shelf: ReturnType<typeof mountUnitShelf>;
  stats: ReturnType<typeof mountStatsOverlay>;
  graphics: GraphicsActions;
  pause: ReturnType<typeof mountEscMenu>;
  watch: ReturnType<typeof mountStopwatch>;
  motions: ReturnType<typeof mountFeedback>;
}

/** The battle `ctx` and the HUD's `parts` as the panels are mounted with them, the shelf's host made. */
export const hudMount = (ctx: Pick<BattleCtx, 'battle' | 'table' | 'view' | 'clock' | 'gpu' | 'ui' | 'camera'>, parts: Omit<HudMount, keyof BattleCtx | 'shelfHost'>): HudMount => ({
  battle: ctx.battle, table: ctx.table, view: ctx.view, clock: ctx.clock, gpu: ctx.gpu, ui: ctx.ui, camera: ctx.camera, ...parts, shelfHost: document.body.appendChild(document.createElement('div')),
});

/** Whether the next wave's sign stands in the world: not (the owner, 2026-12-10, "I also want to remove these signs":
 * a mission is one whole mission, not a series of waves, though the enemy may still come in waves behind it). */
const SHOW_WAVE_SIGN: boolean = false;

/** The next wave's sign standing in the world where the view takes props (src/ui/waveSign.ts): its gold strip calls the
 * wave early (paused too); none otherwise, and none while SHOW_WAVE_SIGN is off. */
async function boardIn({ battle, table, view, shelfHost, signal }: HudMount) {
  if (!SHOW_WAVE_SIGN) return { value: null, dispose: () => {} };
  // (Each type's kind on the board: its air defence's, or an armoured infantry carrier's, MECH; the rest armour.)
  const kinds = boardKinds(table.types);
  const boardParts = view.props ? await signParts() : null;
  const waveBoard = boardParts && view.props ? mountWaveSign(boardParts, view.props, view.overlay, kinds, shelfHost, () => { callEarly(battle, table); }, signal) : null;
  return { value: waveBoard, dispose: () => waveBoard?.dispose() };
}

/** The unit shelf and its store, opened from an empty stand: an item bought is on its way (the rules take the
 * purchase); the cards made again each frame the fleet changes. */
function shelfIn({ battle, table, view, clock, ui, shelfHost, shelfModel, cardsOf, pickAsset, signal }: HudMount) {
  const storeItems = shopOf(table).flatMap(i => { const a = table.assets.find(q => q.id === i.asset); return a ? [{ id: i.id, asset: a, price: i.price }] : []; });
  // (Time stands still while the store is open, the safer default: a choice for the owner. Closed, as it was.)
  let wasPaused = false;
  const onStore = (isOpen: boolean) => { if (isOpen) { wasPaused = clock.isPaused; clock.isPaused = true; } else if (!wasPaused && !isLost(battle)) clock.isPaused = false; };
  const list = mountUnitShelf(shelfModel, shelfHost, cardsOf(), pickAsset, { items: storeItems, buy: id => { buy(battle, id); }, onOpen: onStore }, signal);
  // The picture's own controls (the look view's aircraft window) pick as the cards do.
  view.listen?.({ pickAsset });
  /** The fleet's ids as the cards were last made: made again when it changes. */
  let cardsKey = '';
  // (The money and the mission's stars are the shelf's ends, src/ui/shelf/shelfEnds.ts: the shelf is the whole HUD
  // apart from the watch, the owner's brief of 2026-11-28. The kit's counter and objectives card are no longer shown.)
  return {
    value: list,
    update(hud: HudModel): void {
      const cards = cardsOf(), key = cards.map(a => a.id).join(' ') + ` ${battle.arriving.length}`;
      if (key !== cardsKey) { cardsKey = key; list.rebuild(cards); if (ui.picked >= battle.fleet.length) ui.picked = 0; }
      if (ui.stagedStars) Object.assign(hud, { stars: ui.stagedStars });
      list.update(hud.assets, { money: hud.money, stars: hud.stars, shop: hud.shop, turnarounds: cardsOf().map(a => (battle.fleet.includes(a) ? rearmOf(battle, a) : undefined)),
        // (Each unit's charges and cooldown, as the Snapshot's `cooldowns` are made: the rules' cooldownOf, #648.)
        cooldowns: cardsOf().map(a => (battle.fleet.includes(a) ? cooldownOf(battle, a) : undefined)), stands: table.fleet?.stands });
    },
    attach: () => { if (view.overlay) list.attach(view.overlay); },
    dispose: () => { list.dispose(); shelfHost.remove(); },
  };
}

/** The graphics (GRAPHICS on the ESC menu's OPTIONS, src/ui/board/escMenu.ts) over the stats overlay `stats` they turn
 * on: the player's settings put into the picture at once and kept in this browser. */
function graphicsIn(m: HudMount, stats: ReturnType<typeof mountStatsOverlay>) {
  const { view, gpu } = m;
  const kept = loadGraphics(), canvas = gpu.canvas;
  const keep = () => saveGraphics({ rung: view.graphics?.get() ?? kept.rung, stats: stats.isShown });
  const actions: GraphicsActions = {
    get: () => view.graphics?.get() ?? kept.rung,
    // (What is asked for kept at once: the view holds its old settings until the new ones' pipelines are built.)
    set: r => { const done = view.graphics?.set(r); saveGraphics({ rung: r, stats: stats.isShown }); return done; },
    stats: () => stats.isShown,
    setStats: on => { stats.show(on); keep(); },
    live: () => { const f = view.graphics?.frameStats(); return { gpuMs: f?.gpuMs ?? null, cpuMs: f?.cpuMs ?? 0, w: canvas.width, h: canvas.height }; },
  };
  return { value: actions };
}

/** How far the world's camera tilts up toward the horizon as the camera rises to the wall's screen, rad. */
const CAMERA_RISE = 0.45;

/** The wall's screen of the battle mounted with `m` (the result and the ESC menu's sheets as slides projected on it,
 * src/ui/board), made at its first asking; null where the view has no overlay. */
const boards = new WeakMap<AbortSignal, Whiteboard>();
function boardOf({ view, signal, status }: Pick<HudMount, 'view' | 'signal' | 'status'>): Whiteboard | null {
  if (!view.overlay) return null;
  let b = boards.get(signal);
  if (!b) { b = mountBoard(view.overlay, document.body, signal, { before: status }); boards.set(signal, b); }
  return b;
}

/** The feedback's motions: the moments the HUD answers with a motion (src/game/hudCues.ts), played once each; the last
 * frame's model, the assets seen ready in this mission. */
function motionsIn({ root }: HudMount) {
  let lastHud: HudModel | null = null;
  const met = new Set<string>();
  const motions = mountFeedback(root);
  return { value: motions, update(hud: HudModel): void { motions.play(cuesOf(lastHud, hud, met)); lastHud = hud; } };
}

/** The battle's HUD, panel by panel, in the order they are mounted (and take their keys) and brought up to date; the
 * view's overlay holds the watch, then the shelf. The graphics' actions are made before the ESC menu that shows them;
 * the menu after the orders (src/game/app.ts), as it takes Escape in the capture phase and a drag's Escape must cancel
 * the drag first. */
export const HUD_PANELS: PanelList<HudMount, HudPanels, HudModel> = [
  { id: 'board', mount: boardIn },
  { id: 'shelf', overlay: 1, mount: shelfIn },
  { id: 'stats', mount: ({ root }) => { const stats = mountStatsOverlay(root); stats.show(loadGraphics().stats); return { value: stats }; } },
  { id: 'graphics', mount: (m, { stats }) => graphicsIn(m, stats!) },
  // The ESC menu (its list, OPTIONS with the sound, the aim and the graphics, CONTROLS): opened by Escape or the clock's
  // menu pusher, never by a plain pause. (Slides on the wall's screen, src/ui/board; the screen and the camera's rise
  // moved each frame here.)
  {
    id: 'pause', mount: (m, { graphics }) => {
      const { audio, clock, leave, signal, camera, battle } = m, board = boardOf(m), actions = pauseActionsOf(audio, clock, leave);
      if (board) {
        const panel = mountEscMenu({
          where: 'battle', head: () => ({ left: `POINT ALPHA - ${m.missionName.toUpperCase()}`.replace(/ - $/, ''), right: `HELD ${mmssRound(battle.time)}` }),
          sound: actions, hold: actions.hold, resume: actions.resume, canOpen: () => board.kind === null || board.kind === 'pause',
          restart: actions.again, exit: actions.chapter, graphics: graphics!, reset: m.reset, quit: desktopQuit(),
        }, board, signal);
        // (The camera rising to the wall's screen: the world's camera tilted up toward the horizon as far as the board
        // has risen, and given its own tilt back exactly as it comes down; the battle held meanwhile, as today.)
        let tiltFrom: number | null = null;
        const lean = () => { const l = board.lift; if (l > 0) { tiltFrom ??= camera.el; camera.el = Math.max(0.2, tiltFrom - CAMERA_RISE * l); } else if (tiltFrom !== null) { camera.el = tiltFrom; tiltFrom = null; } };
        return { value: panel, update: () => { panel.update(clock.isPaused); board.tick(); lean(); } };
      }
      // (A view with no overlay has no screen to show it on: no pause panel there.)
      return { value: { isOpen: () => false, toggle: () => {}, update: () => {} } };
    },
  },
  // The time-keeping: the stopwatch in the view's top-right corner (src/ui/stopwatch.ts), for the clock plate and the
  // wave's strip; in the view's overlay where it has one.
  {
    id: 'watch', overlay: 0, mount: ({ battle, view, clock, root, status, watchModel, hasWatch, signal }, { pause }) => {
      const watch = mountStopwatch(watchModel, status, clock, () => pause!.toggle(), signal, [root]);
      // No words: the time, a pause sign, the speed.
      return { value: watch, update: (hud: HudModel) => watch.update(battle.time, isLost(battle), hud), attach: () => { if (view.overlay && hasWatch) watch.attach(view.overlay); }, dispose: () => watch.dispose() };
    },
  },
  { id: 'motions', mount: motionsIn },
];
