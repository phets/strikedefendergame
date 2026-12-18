/**
 * The ESC menu in the map room (in the strike video game; the owner, 2026-12-13: "an options menu always reachable via
 * ESC"): its list on the wall's screen behind the table (RESUME, CHAPTERS, OPTIONS, CONTROLS and the desktop build's QUIT
 * GAME: src/ui/board/escMenu.ts), the graphics on its OPTIONS (the owner, 2026-12-04: the panel "should also be
 * available in the table room") and their stats overlay (src/ui/statsOverlay.ts), the same settings kept in this
 * browser (src/render/core/graphicsSettings.ts).
 *
 * A change is kept at once and handed on: to the table (`apply`: its picture's size live; its shadows and ambient
 * occlusion, built with the room, from its next build, after the next battle), and to the battle's view built behind
 * it (`world`), so the dive lands in the picture chosen. The panel is the table's only while the table draws (`on`,
 * `off`): the battle's own panel takes over from the dive.
 *
 * @module
 */
import { mountEscMenu } from '../board/escMenu';
import type { Whiteboard } from '../board/whiteboard';
import type { GraphicsActions, PauseActions } from '../board/boardKeys';
import type { Head, Slide } from '../board/boardLayout';
import { desktopQuit } from '../../game/desktop';
import { compOf } from '../room/roomComps';
import { mountStatsOverlay } from '../statsOverlay';
import { loadGraphics, saveGraphics, type Graphics } from '../../render/core/graphicsSettings';
import type { Rung } from '../../render/core/quality';

/** What the table hands the panel: its canvas, its settings put into its picture, the battle's view's, and its frames'
 * pace and counts. */
interface TableGraphicsHost {
  canvas: HTMLCanvasElement;
  /** Settings `r` put into the table's picture. */
  apply(r: Rung): void;
  /** Settings `r` put into the battle's view built behind the table, where there is one. */
  world(r: Rung): void;
  /** The table's frames' average time, ms. */
  paceMs(): number;
  /** The last frame's draw calls and triangles. */
  counts(): { draws: number; triangles: number };
  /** The screen on the wall behind the table the menu is projected on (the room's, tableFrames.ts), once the room is
   * built. */
  board?(): Whiteboard | null;
  /** The operations room's middle screen, where the menu's sheets come down under the list (`?room=ops`). */
  sheet?(): Whiteboard | null;
  /** The ESC menu's parts in the room: whether it may open now (the case open, nothing under way), whether a chapter
   * is loading, the list's head, the CHAPTERS sheet, the page's sound, RESET PROGRESS. */
  menu: { canOpen(): boolean; isBusy(): boolean; head(): Head; chapters: { slide(): Slide; choose(id: string): void }; upgrades?: UpgradeParts; units?: UnitsParts; sound?: SoundParts; reset?(): void };
}

/** The map's upgrade sheet (src/ui/table/tableUpgrades.ts): laid out with a node in view, a word pressed, every node's
 * sheet painted ahead. */
type UpgradeParts = { slide(shown: string | null): Slide; press(id: string, shown: string | null): string | null; ahead(): Slide[] };

/** The ops room's UNITS sheet (src/ui/table/tableUnits.ts): laid out, the keys' start, a word pressed. */
type UnitsParts = { slide(shown?: string | null): Slide; focus(): string; press(id: string): void };

/** The sound's volume and mute as the page keeps them. */
type SoundParts = { readonly volume: number; setVolume(v: number): void; readonly isMuted: boolean; setMuted(m: boolean): void };

/** The table's menu and overlay: `on` when the table starts drawing (returns the settings kept, which it draws with),
 * `off` when it stops; `begin` and `end` round each table frame. */
interface TableGraphics { on(): Rung; off(): void; begin(): void; end(): void;
  /** The ESC menu's sheet on under its list (null: none): the ops room's camera frames it (roomComps.ts stateOf). */
  sheet(): string | null }

/** A page with no sound of its own: the volume and mute held here (none is heard). */
const NO_SOUND: SoundParts = { volume: 0.8, isMuted: false, setVolume(v) { (this as { volume: number }).volume = v; }, setMuted(m) { (this as { isMuted: boolean }).isMuted = m; } };

/** The panel and overlay for the table described by `host`, off until `on`. */
export function createTableGraphics(host: TableGraphicsHost): TableGraphics {
  const stats = mountStatsOverlay(document.body);
  let chosen: Graphics = loadGraphics(), scope: AbortController | null = null, menu: ReturnType<typeof mountEscMenu> | null = null;
  const keep = (next: Graphics) => { chosen = next; saveGraphics(chosen); };
  return {
    on() {
      // (Read again: a battle's panel may have changed them since.)
      chosen = loadGraphics();
      stats.show(chosen.stats);
      if (scope) return chosen.rung;
      scope = new AbortController();
      const actions: GraphicsActions = {
        get: () => chosen.rung,
        set: r => { keep({ ...chosen, rung: r }); host.apply(r); host.world(r); },
        stats: () => stats.isShown,
        setStats: isOn => { stats.show(isOn); keep({ ...chosen, stats: isOn }); },
        live: () => ({ gpuMs: null, cpuMs: host.paceMs(), w: host.canvas.width, h: host.canvas.height }),
      };
      // (The menu's sheets slides on the screen on the wall behind the table, the camera rising to it. Nothing runs on
      // the table while it waits: no clock to hold.)
      const board = host.board?.() ?? null, sheet = host.sheet?.() ?? null, sound = host.menu.sound ?? NO_SOUND, m = host.menu;
      const audio: Pick<PauseActions, 'volume' | 'setVolume' | 'isMuted' | 'setMuted'> = { volume: () => sound.volume, setVolume: v => sound.setVolume(v), isMuted: () => sound.isMuted, setMuted: v => sound.setMuted(v) };
      if (board) {
        menu = mountEscMenu({
          where: 'map', head: m.head, sound: audio, hold: () => {}, resume: () => {}, canOpen: () => m.canOpen() && (board.kind === null || board.kind === 'pause'),
          isBusy: m.isBusy, chapters: m.chapters, ...(m.upgrades ? { upgrades: m.upgrades } : {}), ...(m.units ? { units: m.units } : {}), graphics: actions, reset: () => m.reset?.(), quit: desktopQuit(), ...(sheet ? { sheet } : {}), split: compOf() !== null,
        }, board, scope.signal);
      } else console.error('the table has no room yet to hang the ESC menu\'s screen in');
      return chosen.rung;
    },
    off() { scope?.abort(); scope = null; menu = null; stats.show(false); },
    begin: () => { stats.begin(); menu?.update(); },
    sheet: () => menu?.sheet() ?? null,
    end() { stats.sample({ ...host.counts(), gpuMs: null }); stats.end(); },
  };
}
