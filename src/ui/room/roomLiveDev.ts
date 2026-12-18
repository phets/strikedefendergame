/**
 * The ops room's live mode's frame-time readout (in the strike video game; `?room=ops&live=1`, a dev page the owner
 * keeps open while a layout is changed: docs/roles/rendering.md, "The ops room live"): a hidden key (` , the backquote)
 * shows or hides a tiny line in the corner with the frames' cost, so a change's cost is seen as it lands: the mean
 * and worst time from a frame's start to the GPU's finish of it, and the mean pace (the display's rate caps it).
 *
 * @module
 */
import { bindKeys } from '../keymap';

/** The readout's key (`KeyboardEvent.code`). */
const KEY = 'Backquote';
/** How often the line is written, ms, and over how many of the last frames. */
const EVERY_MS = 250, OVER = 120;

/** The readout over the frames' recent times `recent` (tableFrames.ts), hidden until its key; returns its removal. */
export function mountLiveReadout(recent: () => { work: readonly number[]; pace: readonly number[] }): () => void {
  const line = document.body.appendChild(document.createElement('div'));
  line.className = 'ops-live-readout';
  line.style.cssText = 'position:fixed;right:6px;bottom:4px;z-index:50;font:11px/1.2 monospace;color:#cfe;background:rgba(0,0,0,.55);padding:2px 5px;pointer-events:none;display:none';
  const mean = (a: readonly number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const write = () => {
    const r = recent(), w = r.work.slice(-OVER), p = r.pace.slice(-OVER);
    line.textContent = `frame ${mean(w).toFixed(1)} ms (worst ${Math.max(0, ...w).toFixed(1)}) · pace ${mean(p).toFixed(1)} ms`;
  };
  const timer = setInterval(() => { if (line.style.display !== 'none') write(); }, EVERY_MS);
  const scope = new AbortController();
  bindKeys('liveReadout', {
    down(e) {
      if (e.code !== KEY || e.repeat) return false;
      line.style.display = line.style.display === 'none' ? 'block' : 'none';
      write();
      return true;
    },
  }, scope.signal);
  return () => { clearInterval(timer); scope.abort(); line.remove(); };
}
