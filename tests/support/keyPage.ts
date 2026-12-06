/**
 * A stand-in for the page's window in the key tests (a video game's keys, src/ui/keymap.ts): its listeners heard as the
 * page hears a key pressed on an element in it, the capture listeners first, then the bubble ones, each in the order
 * added; `stopImmediatePropagation` stops every later one, `stopPropagation` the bubble half; a listener removed while
 * a key is being heard is skipped, one added then is heard only in the half still to come; `{ signal }` removes it.
 *
 * @module
 */

/** A key event as the listeners read it. */
export interface FakeKey {
  type: 'keydown' | 'keyup';
  code: string;
  key: string;
  repeat: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  target: unknown;
  defaultPrevented: boolean;
  preventDefault(): void;
  stopPropagation(): void;
  stopImmediatePropagation(): void;
}

/** The key's character for `code` (US layout): Digit3 is '3', KeyP 'p', Space ' ', the rest their code. */
export const keyOf = (code: string): string => /^Digit\d$/.test(code) ? code.slice(5) : /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : code === 'Space' ? ' ' : code;

interface Heard { type: string; f: (e: FakeKey) => void; capture: boolean; isGone: boolean }

/** A fresh stand-in page. */
export function fakePage() {
  let heard: Heard[] = [];
  const remove = (h: Heard) => { h.isGone = true; heard = heard.filter(x => x !== h); };
  /** Sends `type` of `code`; `onElement` is the focused element's own listener, heard between the two halves. */
  const send = (type: 'keydown' | 'keyup', code: string, o: Partial<FakeKey> = {}, onElement?: (e: FakeKey) => void): FakeKey => {
    let stopAll = false, stopBubble = false;
    const e: FakeKey = {
      type, code, key: keyOf(code), repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: null, defaultPrevented: false,
      preventDefault() { e.defaultPrevented = true; },
      stopPropagation() { stopBubble = true; },
      stopImmediatePropagation() { stopAll = true; stopBubble = true; },
      ...o,
    };
    for (const capture of [true, false]) {
      if (!capture) onElement?.(e);
      if (!capture && stopBubble) break;
      // (The page lists the window's listeners again for each half: one added in the first half is heard in the second.)
      for (const h of heard.filter(x => x.type === type && x.capture === capture)) {
        if (h.isGone) continue;
        h.f(e);
        if (stopAll) return e;
      }
    }
    return e;
  };
  return {
    addEventListener(type: string, f: (e: FakeKey) => void, o?: boolean | { capture?: boolean; signal?: AbortSignal }) {
      const opts = typeof o === 'object' ? o : { capture: !!o };
      if (opts.signal?.aborted) return;
      const h: Heard = { type, f, capture: !!opts.capture, isGone: false };
      heard = [...heard, h];
      opts.signal?.addEventListener('abort', () => remove(h));
    },
    /** Presses `code` (and releases it, unless `o.isHeld`; `o.onElement` hears it on the element pressed on): the
     * pressed key's event. */
    press(code: string, o: Partial<FakeKey> & { isHeld?: boolean; onElement?: (e: FakeKey) => void } = {}): FakeKey {
      const { isHeld, onElement, ...rest } = o, e = send('keydown', code, rest, onElement);
      if (!isHeld) send('keyup', code, rest);
      return e;
    },
    /** Releases `code`. */
    release(code: string): FakeKey { return send('keyup', code); },
    /** How many listeners it holds. */
    get count() { return heard.length; },
  };
}

/** A stand-in page. */
export type FakePage = ReturnType<typeof fakePage>;
