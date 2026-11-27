/**
 * The request tray (a video game's shop, of the field kit, src/ui/kit.ts): one request control, a round rubber cap at
 * the left end of the flights' shelf (or the R key), opens a shelf centred above the flights, the world dimmed a little
 * behind it. On it, every type that can be asked for as a card larger than a flight's slab (its lit portrait, its name,
 * its weapon's drawing and the rounds it comes with), the aircraft in one group and the artillery in another, each with
 * its price on a paper tag hung from it. A press on a card buys it (the tray stays open for the next); what the money
 * does not cover is dim, its price in red ink with the shortfall in red under the tag; with the money there but no
 * slot free, dim only. For a newcomer the cap glows slowly while the money covers something new. The cap again, Escape, R or a press on the dimmed world closes it. No words (docs/HOUSE-RULES.md 0b).
 *
 * Drawing and input only: the rules take the purchase (src/rules/battle.ts buy).
 *
 * @module
 */
import type { AssetSpec } from '../rules/battle';

import { storesLamp } from '../game/cues';
import type { HudModel } from '../game/hudModel';
import { glyph, portrait } from './assets';
import { loadPictures, useKit } from './kit';
import sheet from './tray.css?inline';

/** One thing the tray offers: the shop item's id, the asset type it gives, its price. */
export interface TrayItem { id: string; asset: AssetSpec; price: number }

/** How an item's card and tag look for one frame, as plain data: open to buy; short of money (the price in red,
 * the shortfall shown); or full (the money is there, no slot is free). */
export interface TagLook { state: 'open' | 'short' | 'full'; lack: string }

/** The look of the shop's item `i` (src/game/hudModel.ts). */
export function tagLook(i: { isAffordable: boolean; short: number }): TagLook {
  return { state: i.isAffordable ? 'open' : i.short > 0 ? 'short' : 'full', lack: i.short > 0 ? `−${Math.ceil(i.short)}` : '' };
}

/** The tags' tilts, deg, in turn: hung by hand, none quite straight. */
const TILTS = [-3, 2, -1, 3, -2];

/** A card for item `i`, the `k`-th on the tray. */
function card(i: TrayItem, k: number): string {
  const a = i.asset, pips = '<i></i>'.repeat(a.weapon.rounds);
  return `<div class="item" data-id="${i.id}" data-sound="buy"><div class="face kit-frame kit-glass"><div class="port">${portrait(a)}<div class="name">${a.name.split(' ')[0]}</div></div>`
    + `<div class="row">${glyph(a.weapon)}<div class="pips">${pips}</div></div></div><i class="string"></i><div class="tag" style="--tilt:${TILTS[k % TILTS.length]}deg"><b>$${i.price}</b></div><div class="lack"></div></div>`;
}

/** The request control and its tray, added to the page: `buy(id)` is called when an item's card is pressed. */
export function requestTray(items: readonly TrayItem[], buy: (id: string) => void, at: HTMLElement = document.body, signal?: AbortSignal) {
  const own = { id: 'kit-tray-sheet', sheet };
  const tray = at.appendChild(Object.assign(document.createElement('div'), { className: 'tray' }));
  const cap = at.appendChild(Object.assign(document.createElement('div'), { className: 'request' }));
  useKit(tray, own);
  useKit(cap, own);
  cap.dataset.sound = 'tile';
  cap.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"><path d="M12 3V21M3 12H21"/></svg>';
  const group = (isAir: boolean) => `<div class="group"><i class="lip kit-solid"></i>${items.map((i, k) => (!!i.asset.pass === isAir ? card(i, k) : '')).join('')}</div>`;
  tray.innerHTML = `<div class="dim"></div><div class="shelf">${[true, false].filter(isAir => items.some(i => !!i.asset.pass === isAir)).map(group).join('')}</div>`;
  loadPictures(tray);
  const cards = items.map(i => tray.querySelector<HTMLElement>(`.item[data-id="${i.id}"]`)!), lacks = cards.map(c => c.querySelector<HTMLElement>('.lack')!);
  const shown: string[] = [];
  /** The items the money has covered in this mission, and whether the cap's lamp is lit (src/game/cues.ts storesLamp). */
  const covered = new Set<string>();
  let isLit = false;
  const open = (isOpen: boolean) => { tray.classList.toggle('open', isOpen); cap.classList.toggle('open', isOpen); };
  const isOpen = () => tray.classList.contains('open');
  /** A class put on `el` for `ms` (a press, a refusal), then taken off. */
  const flash = (el: HTMLElement, name: string, ms: number) => { el.classList.add(name); setTimeout(() => el.classList.remove(name), ms); };
  // Every press on the cap or the open tray is theirs (none reaches the map).
  cap.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); open(!isOpen()); });
  tray.addEventListener('pointerdown', e => {
    e.stopPropagation();
    const item = (e.target as HTMLElement).closest<HTMLElement>('.item');
    if (!item) { if (!(e.target as HTMLElement).closest('.shelf')) open(false); return; }
    // What cannot be bought answers on its tag, with no words: a shake.
    if (item.classList.contains('short') || item.classList.contains('full')) { flash(item, 'refused', 240); return; }
    flash(item, 'pressed', 140);
    buy(item.dataset.id!);
  });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) open(!isOpen());
    if (e.code === 'Escape') open(false);
  }, { signal });
  return {
    /** Each card's look for this frame, from the panels' model's shop (in the items' order): written only when it
     * changes. */
    update(shop: HudModel['shop']) {
      // The lamp for a newcomer: lit while there is something new the money covers, until the stores are opened.
      const lit = storesLamp(covered, shop, isLit, isOpen());
      if (lit !== isLit) { isLit = lit; cap.classList.toggle('hint', lit); }
      items.forEach((i, k) => {
        const s = shop.find(q => q.id === i.id);
        if (!s) return;
        const look = tagLook(s), key = `${look.state} ${look.lack}`;
        if (shown[k] === key) return;
        shown[k] = key;
        cards[k]!.classList.toggle('short', look.state === 'short');
        cards[k]!.classList.toggle('full', look.state === 'full');
        // (What the sound hears a press on it: a purchase, or a refusal.)
        cards[k]!.dataset.sound = look.state === 'open' ? 'buy' : 'refused';
        if (look.lack) lacks[k]!.textContent = look.lack;
      });
    },
  };
}
