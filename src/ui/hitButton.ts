/**
 * The invisible presses laid over the video game's 3D pictures (the stopwatch, the unit shelf, its store, the wave
 * sign, the sand table): a plain button with no look of its own, placed over a part of the picture, and a block that
 * swallows presses so none reaches the map under it.
 *
 * The look stays inline on each element (`HIT_LOOK`), not in a class of the kit's sheet: an inline style outranks the
 * styles' `.hud button` rules (the console style's padding would grow the watch's presses) and needs no sheet in the
 * page (the sand table's presses can come before the kit's sheet).
 *
 * @module
 */

/** A hit button's look: none at all (no background, border, padding, margin or outline; the pointer as a hand). */
const HIT_LOOK = 'background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';

/** How a hit button is laid out and what it does. */
interface HitOptions {
  /** `fixed` to the page or `absolute` in its host (the default). */
  position?: 'absolute' | 'fixed';
  /** Whether it takes presses itself (`pointer-events:auto`) inside a host that takes none (the default: true). */
  isPointerAuto?: boolean;
  /** More inline style after the look (`display:none`, a `z-index`), each rule after a semicolon. */
  extra?: string;
  /** Whether Tab reaches it (the default: false, it is pressed only with the pointer). */
  isTabbable?: boolean;
  /** Called on a press (pointerdown); the press is swallowed (no default, no bubbling to the map). */
  onPress?: () => void;
  /** Ends the press listener when it aborts. */
  signal?: AbortSignal;
}

/** The inline style of a hit button laid out by `o`: the very strings the copies used before they were shared. */
export function hitCssOf(o: HitOptions = {}): string {
  const pointer = (o.isPointerAuto ?? true) ? 'pointer-events:auto;' : '';
  return `position:${o.position ?? 'absolute'};${pointer}${HIT_LOOK}${o.extra ? `;${o.extra}` : ''}`;
}

/** Stops a press `e` where it is: no default (no focus, no text pick), no bubbling to the map under it. */
const swallow = (e: Event): void => { e.preventDefault(); e.stopPropagation(); };

/** A hit button added to `host`, carrying `data` (its `data-*`), laid out and acting by `o`. */
export function addHitButton(host: HTMLElement, data: Record<string, string>, o: HitOptions = {}): HTMLButtonElement {
  const b = host.appendChild(document.createElement('button'));
  if (!o.isTabbable) b.tabIndex = -1;
  b.style.cssText = hitCssOf(o);
  Object.assign(b.dataset, data);
  const onPress = o.onPress;
  if (onPress) b.addEventListener('pointerdown', e => { swallow(e); onPress(); }, o.signal ? { signal: o.signal } : undefined);
  return b;
}

/** A block added to `host` that swallows every press on it (sized and placed by its caller): nothing under it, the
 * map least of all, is reached. */
export function addPressBlock(host: HTMLElement): HTMLDivElement {
  const block = host.appendChild(document.createElement('div'));
  block.style.cssText = 'position:absolute;pointer-events:auto';
  block.addEventListener('pointerdown', swallow);
  return block;
}
