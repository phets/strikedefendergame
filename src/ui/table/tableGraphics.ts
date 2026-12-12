/**
 * The graphics panel in the map room (in the strike video game; the owner, 2026-12-04: the panel "should also be
 * available in the table room"): the battle's G panel (src/ui/graphicsPanel.ts) and its stats overlay
 * (src/ui/statsOverlay.ts) on the sand table, the same settings kept in this browser
 * (src/render/core/graphicsSettings.ts).
 *
 * A change is kept at once and handed on: to the table (`apply`: its picture's size live; its shadows and ambient
 * occlusion, built with the room, from its next build, after the next battle), and to the battle's view built behind
 * it (`world`), so the dive lands in the picture chosen. The panel is the table's only while the table draws (`on`,
 * `off`): the battle's own panel takes over from the dive.
 *
 * @module
 */
import { mountBoard, mountBoardGraphics } from '../board/boardPanels';
import type { Whiteboard } from '../board/whiteboard';
import type { GraphicsActions } from '../board/boardKeys';
import type * as THREE from 'three/webgpu';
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
  /** The room's scene and camera (the screen on the wall behind the table the panel is projected on), once the room is
   * built. */
  view?(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null;
}

/** The table's panel and overlay: `on` when the table starts drawing (returns the settings kept, which it draws with),
 * `off` when it stops; `begin` and `end` round each table frame. */
interface TableGraphics { on(): Rung; off(): void; begin(): void; end(): void; lift(): number }

/** The panel and overlay for the table described by `host`, off until `on`. */
export function createTableGraphics(host: TableGraphicsHost): TableGraphics {
  const stats = mountStatsOverlay(document.body);
  let chosen: Graphics = loadGraphics(), scope: AbortController | null = null, board: Whiteboard | null = null;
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
        // (Nothing runs on the table while it waits: no clock to hold.)
        hold: () => {},
        release: () => {},
      };
      // (The panel a slide on the screen on the wall behind the table, the camera rising to it.)
      const view = host.view?.() ?? null;
      if (view) { board = mountBoard(view, document.body, scope.signal, { attach: true }); mountBoardGraphics(actions, board, () => false, scope.signal); }
      else console.error('the table has no room yet to hang the graphics panel\'s screen in');
      return chosen.rung;
    },
    off() { scope?.abort(); scope = null; board = null; stats.show(false); },
    begin: () => { stats.begin(); board?.tick(); },
    lift: () => board?.lift ?? 0,
    end() { stats.sample({ ...host.counts(), gpuMs: null }); stats.end(); },
  };
}
