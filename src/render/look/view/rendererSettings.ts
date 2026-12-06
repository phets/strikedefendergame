/**
 * The renderer's settings of a battle view built behind another screen (a video game: the sand table, the one-page
 * plan): the settings three keys every object it draws to (shadows, tone mapping, exposure, colour space) are the host
 * screen's while the view builds, and the view's own are put on only round its own work (its build's steps, its
 * warm-up's draws), then for good at the battle's first frame. (Set on the shared renderer while the world built, the
 * day's light made the sand table build all its materials again.)
 *
 * @module
 */

import type * as THREE from 'three/webgpu';

/** The renderer's settings that three keys what it draws to: a screen's own, kept apart from another's. */
interface RendererSettings { shadows: boolean; tone: THREE.ToneMapping; exposure: number; space: string }

/** The swap between the host screen's settings and the view's own. */
interface SettingsSwap {
  /** The renderer's settings now. */
  now(): RendererSettings;
  /** Puts settings `r` on the renderer. */
  put(r: RendererSettings): void;
  /** Runs `work` with the view's own settings on, the host's put back after (behind another screen; else just runs it). */
  asOwn<T>(work: () => Promise<T>): Promise<T>;
  /** Runs `work` (a wait for the host's next frame) with the host's settings on, the view's own put back after. */
  asHost(work: () => Promise<void>): Promise<void>;
  /** The view built: its own settings kept for its own work, the host's put back on the renderer. */
  built(): void;
  /** The view takes the renderer (its first frame, or the first back from the table): its own settings on for good. */
  take(): void;
  /** The view's own settings: once it has taken the renderer, else while it is built behind; null before. */
  mine(): RendererSettings | null;
  /** Whether the view has taken the renderer (its first frame drawn). */
  hasTaken(): boolean;
}

/** The settings swap for a view on `renderer`, `isBehind` another screen (else the swap does nothing but `now`/`put`). */
export function rendererSettings(renderer: THREE.WebGPURenderer, isBehind: boolean): SettingsSwap {
  const now = (): RendererSettings => ({ shadows: renderer.shadowMap.enabled, tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, space: renderer.outputColorSpace });
  const put = (r: RendererSettings) => { renderer.shadowMap.enabled = r.shadows; renderer.toneMapping = r.tone; renderer.toneMappingExposure = r.exposure; renderer.outputColorSpace = r.space; };
  let host: RendererSettings | null = isBehind ? now() : null, own: RendererSettings | null = null;
  /** The view's own settings once it has taken the canvas (own and host are then gone): warmMore's draws on the table. */
  let viewSettings: RendererSettings | null = null;
  return {
    now,
    put,
    async asOwn<T>(work: () => Promise<T>): Promise<T> {
      if (!host || !own) return work();
      host = now();
      put(own);
      try { return await work(); } finally { own = now(); put(host); }
    },
    async asHost(work) {
      const mine = now();
      put(host!);
      try { await work(); } finally { host = now(); put(mine); }
    },
    built() { if (host) { own = now(); put(host); } },
    take() { const mine = own ?? viewSettings; if (mine) put(mine); viewSettings = now(); host = own = null; },
    mine: () => viewSettings ?? own,
    hasTaken: () => viewSettings !== null,
  };
}
