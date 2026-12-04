/**
 * The stats overlay (in the strike video game; the owner, 2026-12-04: mrdoob/stats.js, to see the game's performance,
 * turned on and off in the graphics panel, off by default, kept between sessions): stats.js's own FPS, MS and MB
 * panels, and three of the game's: the frame's draw calls, its triangles (thousands) and its GPU time (ms, where the
 * GPU's timestamps are on: the page's renderer asks for them while the overlay is kept on, src/game/gpu.ts). A click
 * cycles them. It sits at the bottom right, clear of the stopwatch (top right), the wave strip (top left) and the shelf
 * (bottom left). A dev overlay the owner asked for: drawn in the page, not the 3D world (his exception).
 *
 * @module
 */
import Stats from 'stats.js';

/** The game's panels' scale: draw calls and triangles (thousands) against these; GPU time against 33 ms. */
const MAX = { draws: 3000, ktris: 4000, gpuMs: 33 } as const;

/** The overlay: `begin` and `end` round the page's whole frame (src/game/app.ts), `sample` the frame's renderer counts
 * once a frame; `show` puts it on the page or takes it off. */
export interface StatsOverlay { begin(): void; end(): void; sample(s: { draws: number; triangles: number; gpuMs: number | null }): void; show(on: boolean): void; readonly isShown: boolean }

/** The stats overlay, off the page until shown. */
export function statsOverlay(host: HTMLElement = document.body): StatsOverlay {
  const stats = new Stats(), draws = stats.addPanel(new Stats.Panel('DRAWS', '#ff8', '#220')), tris = stats.addPanel(new Stats.Panel('KTRIS', '#f80', '#210')), gpu = stats.addPanel(new Stats.Panel('GPU MS', '#8cf', '#012'));
  Object.assign(stats.dom.style, { top: 'auto', left: 'auto', right: '12px', bottom: '12px' });
  stats.showPanel(0);
  let isShown = false;
  return {
    get isShown() { return isShown; },
    begin: () => { if (isShown) stats.begin(); },
    end: () => { if (isShown) stats.end(); },
    sample(s) {
      if (!isShown) return;
      draws.update(s.draws, MAX.draws);
      tris.update(s.triangles / 1000, MAX.ktris);
      if (s.gpuMs !== null) gpu.update(s.gpuMs, MAX.gpuMs);
    },
    show(on) {
      isShown = on;
      if (on && !stats.dom.isConnected) host.appendChild(stats.dom);
      if (!on) stats.dom.remove();
    },
  };
}
