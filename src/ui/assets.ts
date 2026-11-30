/**
 * The flights (bottom left): slabs from the field kit (src/ui/kit.ts), one per asset, standing on a shelf as long as
 * they are, each tilted back in perspective, picked by its number key or a press, with no instruction text
 * (docs/HOUSE-RULES.md 0b). The portrait is the slab: a lit 3/4 picture of what it is (src/render/cards/portraits.ts)
 * on display glass in a thin metal frame, its callsign over the picture's lower edge; under it its rounds as one row
 * of pips (a spent one hollow), and an aircraft's hit points as a bar. Its state is the slab's own: a lamp lit when
 * ready; not ready, the portrait grey with a small chip where the lamp was: the stopwatch and the seconds while it
 * turns, rearms or is on its way after a purchase (a thin hand sweeping the portrait), the falling mark and the
 * seconds, cerise, while its strike is on the way; picked, it stands up to face the player and lifts, a cerise clip on
 * its top edge; shot down, it stays, dark and struck off with a red cross, and cannot be picked. The slabs follow the
 * fleet as it changes (`rebuild` keeps the ones that stay, so only a new one slides in).
 *
 * @module
 */
import type { AssetSpec, WeaponSpec } from '../rules/battle';
import { portraitOf, PORTRAITS } from '../render/cards/portraits';

import type { AssetView } from '../game/hudModel';
import inboundGlyph from './glyphs/inbound.svg?raw';
import waitGlyph from './glyphs/cond-time.svg?raw';
import { loadPictures, useKit } from './kit';

/** Seconds left as the slabs show them: whole seconds, m:ss from 100 s. */
const seconds = (s: number) => { const n = Math.max(0, Math.ceil(s)); return n < 100 ? `${n}` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };

/** A tiny drawing of a weapon's pattern (24 × 14 px): a stick's dots in a row, a cluster's ellipse, a salvo's circle, a
 * barrage's pillbox, a strafe's dashes, a guided missile's crosshair (with a radar's arcs for one that takes only anti-aircraft, a trailing
 * wire for a wire-guided one). */
export function glyph(w: WeaponSpec): string {
  const s = w.pattern.shape;
  const body = w.guided?.wire ? '<circle cx="17" cy="7" r="4.5" fill="none" stroke="currentColor"/><circle cx="17" cy="7" r="1.2"/><path d="M0 9Q5 5 8 8T12.5 7" fill="none" stroke="currentColor" stroke-width="0.8"/>'
    : w.guided?.only === 'aa' ? '<circle cx="12" cy="7" r="5" fill="none" stroke="currentColor"/><circle cx="12" cy="7" r="1.4"/><path d="M3 2Q0 7 3 12M21 2Q24 7 21 12" fill="none" stroke="currentColor"/>'
    : s === 'stick' ? [2, 6, 10, 14, 18, 22].map(x => `<circle cx="${x}" cy="7" r="1.6"/>`).join('')
    : s === 'cluster' ? '<ellipse cx="12" cy="7" rx="10" ry="4.5" fill="none" stroke="currentColor"/>' + [5, 9, 13, 17, 8, 15].map((x, k) => `<circle cx="${x}" cy="${k < 4 ? 6 : 9}" r="1"/>`).join('')
      : s === 'salvo' ? '<circle cx="12" cy="7" r="6" fill="none" stroke="currentColor"/>' + [[9, 5], [14, 6], [11, 9], [15, 9]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1"/>`).join('')
        : s === 'barrage' ? '<rect x="2" y="3" width="20" height="8" rx="4" fill="none" stroke="currentColor"/>' + [[6, 6], [10, 8], [14, 6], [18, 8]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1"/>`).join('')
        : s === 'strafe' ? '<line x1="1" y1="7" x2="23" y2="7" stroke="currentColor" stroke-width="2" stroke-dasharray="2 2"/>'
          : '<circle cx="12" cy="7" r="5" fill="none" stroke="currentColor"/><path d="M12 0V4M12 10V14M5 7H9M15 7H19" stroke="currentColor"/>';
  return `<svg width="30" height="18" viewBox="0 0 24 14" fill="currentColor">${body}</svg>`;
}

/** The portrait of asset `a` on its slab's glass: its baked 3/4 picture (by its type), or its weapon's drawing where
 * none is baked. The one place a slab's picture comes from (its image loaded by src/ui/kit.ts loadPictures). */
export function portrait(a: AssetSpec): string {
  const url = portraitOf(a.template ?? a.id);
  // (Its model's id rides along, so a style can draw its own treatment of the portrait: src/ui/kit.ts loadPictures.)
  return url ? `<img data-src="${url}" data-art="${Object.keys(PORTRAITS).find(k => PORTRAITS[k] === url) ?? ''}" alt="" draggable="false">` : glyph(a.weapon);
}

/** The callsign on a slab: an aircraft's whole name, a battery's first word (the slab is narrow). */
const callsign = (a: AssetSpec) => (a.pass ? a.name : a.name.split(' ')[0]!);

/** How a slab looks for one frame, as plain data: its state's class, the seconds on its glass, the share of its sweep
 * done, each round's pip (left, spent, or the one a pass being drawn would spend), and its hit points bar (the share
 * kept and the share a pass being drawn would lose; none for the artillery). */
export interface SlabLook {
  state: 'ready' | 'in' | 'wait' | 'arriving' | 'lost' | 'idle';
  seconds: string;
  done: number;
  pips: ('on' | 'off' | 'spend')[];
  hp: { keep: number; lose: number } | null;
}

/** The slab's look for asset view `v` (src/game/hudModel.ts). */
export function slabLook(v: AssetView): SlabLook {
  const st = v.state, w = v.weapon, most = Math.max(w.spec.rounds, w.rounds);
  const state = st.kind === 'inbound' ? 'in' : st.kind === 'rearming' ? 'wait' : st.kind === 'down' ? 'lost' : st.kind;
  const pips = Array.from({ length: most }, (_, k) => (k >= w.rounds ? 'off' : w.isSpending && k === w.rounds - 1 ? 'spend' : 'on'));
  const now = Math.max(0, v.hp?.now ?? 0), keep = v.hp?.after ?? now;
  return {
    state, pips,
    seconds: st.kind === 'inbound' || st.kind === 'rearming' || st.kind === 'arriving' ? seconds(st.inS) : '',
    done: st.kind === 'rearming' || st.kind === 'arriving' ? Math.min(1, Math.max(0, st.done)) : 0,
    hp: v.hp ? { keep: keep / v.hp.max, lose: (now - keep) / v.hp.max } : null,
  };
}

/** The chip's two pictograms: the stopwatch of a wait, the falling mark of a strike on its way. */
const CHIP_GLYPHS = waitGlyph.replace('<svg ', '<svg class="g-wait" ') + inboundGlyph.replace('<svg ', '<svg class="g-in" ');

/** A new slab for asset `a`. */
function newSlab(a: AssetSpec): HTMLElement {
  const slab = Object.assign(document.createElement('div'), { className: 'slab' });
  slab.dataset.id = a.id;
  // (What the sound hears a press on: src/audio reads `data-sound`.)
  slab.dataset.sound = 'card';
  slab.innerHTML = '<i class="cast"></i>'
    + `<div class="face kit-frame kit-glass"><div class="port">${portrait(a)}<i class="sweep"></i><div class="chip">${CHIP_GLYPHS}<b></b></div><div class="name">${callsign(a)}</div><i class="lamp"></i></div>`
    + `<div class="pips"></div><div class="hp${a.pass ? '' : ' none'}"><i></i><s></s></div></div><i class="strike"></i><i class="clip"></i>`;
  loadPictures(slab);
  return slab;
}

/** One slab's parts, found once, and what each last showed (written again only when it changes: no style or layout
 * work on the other frames). */
interface Slab { root: HTMLElement; sweep: HTMLElement; secs: HTMLElement; pips: HTMLElement; keep: HTMLElement; lose: HTMLElement; shown: Record<string, string> }

/** Writes `value` under `key` with `write`, only if the slab does not show it already. */
function show(s: Slab, key: string, value: string, write: (value: string) => void): void {
  if (s.shown[key] === value) return;
  s.shown[key] = value;
  write(value);
}

/** The rack in `host`: `pick(k)` is called with the asset's index when its key or slab is pressed. */
export function assetList(host: HTMLElement, first: readonly AssetSpec[], pick: (k: number) => void, signal?: AbortSignal) {
  host.className = 'assets';
  useKit(host);
  host.innerHTML = '<div class="rack"><div class="slabs"></div><div class="deck"></div><div class="rail kit-solid"></div></div>';
  const row = host.querySelector<HTMLElement>('.slabs')!, rail = host.querySelector<HTMLElement>('.rail')!;
  let assets = first, slabs: Slab[] = [];
  // Every press on the rack is the rack's (none reaches the map); one on a slab picks it.
  host.addEventListener('pointerdown', e => {
    e.stopPropagation();
    const k = slabs.findIndex(s => s.root.contains(e.target as Node));
    if (k >= 0) pick(k);
  });
  window.addEventListener('keydown', e => { const k = Number(e.key) - 1; if (k >= 0 && k < assets.length) pick(k); }, { signal });
  /** The slabs made to follow `list`: one that stays is kept as it is, a new one slides in, one gone is taken out. */
  const rebuild = (list: readonly AssetSpec[]) => {
    assets = list;
    const kept = new Map(slabs.map(s => [s.root.dataset.id!, s]));
    slabs = list.map(a => {
      const old = kept.get(a.id);
      if (old) { kept.delete(a.id); return old; }
      const root = newSlab(a), q = (sel: string) => root.querySelector<HTMLElement>(sel)!;
      return { root, sweep: q('.sweep'), secs: q('.chip b'), pips: q('.pips'), keep: q('.hp i'), lose: q('.hp s'), shown: {} };
    });
    for (const s of kept.values()) s.root.remove();
    slabs.forEach((s, k) => { if (row.children[k] !== s.root) row.insertBefore(s.root, row.children[k] ?? null); });
    rail.innerHTML = list.map((_, k) => `<span>${k + 1}</span>`).join('');
  };
  rebuild(first);
  return {
    rebuild,
    /** Each slab's look for this frame, from the panels' model (src/game/hudModel.ts): no words. */
    update(views: readonly AssetView[]) {
      slabs.forEach((s, k) => {
        const v = views[k];
        if (!v) return;
        const look = slabLook(v);
        show(s, 'class', `slab ${look.state}${v.isPicked ? ' picked' : ''}`, c => { s.root.className = c; });
        // (Their length rides along: a style that sets them large sizes them by it.)
        show(s, 'secs', look.seconds, t => { s.secs.textContent = t; s.secs.dataset.n = `${t.length}`; });
        show(s, 'done', look.done.toFixed(2), d => s.sweep.style.setProperty('--done', d));
        show(s, 'pips', look.pips.join(' '), () => { s.pips.innerHTML = look.pips.map(p => `<i class="${p}"></i>`).join(''); });
        show(s, 'keep', `${(100 * (look.hp?.keep ?? 0)).toFixed(1)}%`, w => { s.keep.style.width = w; });
        show(s, 'lose', `${(100 * (look.hp?.lose ?? 0)).toFixed(1)}%`, w => { s.lose.style.width = w; });
      });
    },
  };
}
