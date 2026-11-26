/**
 * What a look page tells tools/look/measure.mjs (`window.__look`): when it is ready, the adapter and what it falls
 * short of, the views it can be put at and how, and the frame times over a number of frames (CPU, and the GPU's own
 * where timestamp queries exist). One shape for every step's page.
 *
 * @module
 */

/** A look page's report. */
export interface LookReport {
  ready: boolean;
  adapter: string;
  shortfall: string[];
  trees: number;
  /** The fixed views it is pictured from, by name, and the camera put at one. */
  views: string[];
  setView(view: string): void;
  /** The mean frame time over `n` frames, ms. */
  frames(n: number): Promise<{ cpuMs: number; gpuMs: number | null }>;
}

declare global { interface Window { __look: Partial<LookReport> } }

/** The page's report, made empty (not ready). */
export function startReport(): Partial<LookReport> {
  window.__look = { ready: false };
  return window.__look;
}
