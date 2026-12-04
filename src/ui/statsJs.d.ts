/**
 * The types of stats.js (mrdoob/stats.js, npm stats.js 0.17.0, MIT), the stats overlay's (statsOverlay.ts): what it
 * uses of it.
 *
 * @module
 */
declare module 'stats.js' {
  /** One of the overlay's graphs: its name, ink and ground; `update` adds a value against the graph's maximum. */
  class Panel {
    constructor(name: string, fg: string, bg: string);
    /** The panel's canvas. */
    dom: HTMLCanvasElement;
    /** Adds `value`, the graph scaled to `max`. */
    update(value: number, max: number): void;
  }
  /** The overlay: FPS, MS and MB panels, a click cycling them. */
  class Stats {
    /** Its element (fixed at the top left until placed). */
    dom: HTMLDivElement;
    /** Adds a panel of its own. */
    addPanel(panel: Panel): Panel;
    /** Shows panel `n`. */
    showPanel(n: number): void;
    /** A frame begins. */
    begin(): void;
    /** A frame ends: the time since `begin`, the frames a second. */
    end(): number;
    static Panel: typeof Panel;
  }
  export default Stats;
}
