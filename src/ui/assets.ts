/**
 * The asset list: one card per asset, picked by its number key or a click, with no instruction text
 * (docs/HOUSE-RULES.md 0b). Each card shows its key and name, a row of its weapons (each a small drawing of its
 * pattern's shape with the rounds left; the one picked lit; a click on one picks it, and the asset's number key pressed
 * again picks the next that has rounds), and its state as the world would show it: lit when ready; a countdown while
 * its strike is on the way; a bar filling, with its seconds, while it turns or rearms. An aircraft's card also shows its
 * hit points as a bar and a number; shot down, its card goes dark and cannot be picked. The card picked glows; the
 * cursor ring is that asset's. A bought asset on its way has its card already, dim, its bar filling as it comes (▲ and
 * its countdown); the cards follow the fleet as it changes (`rebuild`).
 *
 * @module
 */
import type { AssetSpec, WeaponSpec } from '../rules/battle';

/** An asset's state for its card: ready, its strike on the way (seconds to impact), or rearming (seconds left, share
 * done). */
export type AssetState = { kind: 'ready' } | { kind: 'inbound'; inS: number } | { kind: 'rearming'; inS: number; done: number } | { kind: 'idle' } | { kind: 'down' } | { kind: 'arriving'; inS: number; done: number };

/** An aircraft's hit points for its card: left and in all (none for an asset that flies no aircraft). */
export type AssetHp = { now: number; max: number; after?: number } | null;

/** An asset's weapons for its card: which is picked, each one's rounds left, and the one a pass being drawn would
 * spend a round of (its count shown going down: spending the last is a seen choice). */
export interface AssetLoad { picked: number; rounds: number[]; spending?: number }

/** Seconds as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** A tiny drawing of a weapon's pattern (24 × 14 px): a stick's dots in a row, a cluster's ellipse, a salvo's circle, a
 * strafe's dashes, a guided missile's crosshair. */
export function glyph(w: WeaponSpec): string {
  const s = w.pattern.shape;
  const body = s === 'stick' ? [2, 6, 10, 14, 18, 22].map(x => `<circle cx="${x}" cy="7" r="1.6"/>`).join('')
    : s === 'cluster' ? '<ellipse cx="12" cy="7" rx="10" ry="4.5" fill="none" stroke="currentColor"/>' + [5, 9, 13, 17, 8, 15].map((x, k) => `<circle cx="${x}" cy="${k < 4 ? 6 : 9}" r="1"/>`).join('')
      : s === 'salvo' ? '<circle cx="12" cy="7" r="6" fill="none" stroke="currentColor"/>' + [[9, 5], [14, 6], [11, 9], [15, 9]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1"/>`).join('')
        : s === 'strafe' ? '<line x1="1" y1="7" x2="23" y2="7" stroke="currentColor" stroke-width="2" stroke-dasharray="2 2"/>'
          : '<circle cx="12" cy="7" r="5" fill="none" stroke="currentColor"/><path d="M12 0V4M12 10V14M5 7H9M15 7H19" stroke="currentColor"/>';
  return `<svg width="30" height="18" viewBox="0 0 24 14" fill="currentColor">${body}</svg>`;
}

/** The list in `host`: `pick(k)` is called with the asset's index when its key or card is pressed, `pickWeapon(k, j)`
 * when its weapon `j`'s icon is. */
export function assetList(host: HTMLElement, first: readonly AssetSpec[], pick: (k: number) => void, pickWeapon: (k: number, j: number) => void) {
  host.className = 'assets';
  let assets = first, cards: HTMLElement[] = [];
  host.addEventListener('pointerdown', e => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.card');
    if (!card) return;
    e.stopPropagation();
    const k = Number(card.dataset.k), w = (e.target as HTMLElement).closest<HTMLElement>('.w');
    if (w) pickWeapon(k, Number(w.dataset.j)); else pick(k);
  });
  window.addEventListener('keydown', e => { const k = Number(e.key) - 1; if (k >= 0 && k < assets.length) pick(k); });
  /** The cards made again for `list`. */
  const rebuild = (list: readonly AssetSpec[]) => {
    assets = list;
    host.innerHTML = assets.map((a, k) => `<div class="card" data-k="${k}"><div class="top"><span class="key">${k + 1}</span><span class="name">${a.name}</span></div>`
    + `<div class="weapons">${a.weapons.map((w, j) => `<span class="w" data-j="${j}">${glyph(w)}<em></em></span>`).join('')}</div>`
      + `<div class="state"></div><div class="bar"><i></i></div>${a.pass ? '<div class="hp"><b><i></i><s></s></b><span></span></div>' : ''}</div>`).join('');
    cards = [...host.querySelectorAll<HTMLElement>('.card')];
  };
  rebuild(first);
  return {
    rebuild,
    /** Each card's look for this frame: which is picked, each asset's state, hit points and weapons. */
    update(picked: number, states: readonly AssetState[], hps: readonly AssetHp[], loads: readonly AssetLoad[]) {
      cards.forEach((c, k) => {
        const st = states[k]!, load = loads[k]!;
        c.classList.toggle('picked', k === picked);
        c.classList.toggle('ready', st.kind === 'ready');
        c.classList.toggle('down', st.kind === 'down');
        c.classList.toggle('arriving', st.kind === 'arriving');
        c.querySelectorAll<HTMLElement>('.w').forEach((w, j) => {
          w.classList.toggle('on', j === load.picked);
          w.classList.toggle('empty', (load.rounds[j] ?? 0) <= 0);
          const n = load.rounds[j] ?? 0, isSpending = load.spending === j;
          w.classList.toggle('spending', isSpending);
          w.querySelector('em')!.textContent = isSpending ? `${n}→${n - 1}` : `${n}`;
        });
        const hp = hps[k];
        if (hp) {
          // While a pass is drawn, the bar keeps what it would leave and shows the rest it would lose, red.
          const keep = hp.after ?? Math.max(0, hp.now), lose = Math.max(0, hp.now) - keep;
          c.querySelector<HTMLElement>('.hp b i')!.style.width = `${(100 * keep) / hp.max}%`;
          c.querySelector<HTMLElement>('.hp b s')!.style.width = `${(100 * lose) / hp.max}%`;
          c.querySelector<HTMLElement>('.hp span')!.textContent = hp.after === undefined ? `${Math.max(0, Math.ceil(hp.now))}` : `${Math.ceil(hp.now)}→${Math.ceil(hp.after)}`;
        }
        c.querySelector<HTMLElement>('.state')!.textContent = st.kind === 'ready' ? 'READY' : st.kind === 'inbound' ? `▼ ${mmss(st.inS)}` : st.kind === 'rearming' ? mmss(st.inS) : st.kind === 'down' ? '✕' : st.kind === 'arriving' ? `▲ ${mmss(st.inS)}` : '—';
        c.querySelector<HTMLElement>('.bar i')!.style.width = `${Math.round(100 * (st.kind === 'ready' ? 1 : st.kind === 'rearming' || st.kind === 'arriving' ? st.done : 0))}%`;
      });
    },
  };
}
