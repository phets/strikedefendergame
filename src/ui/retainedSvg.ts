/**
 * The HUD's overlay kept alive between frames (a video game; the frame-time work of 2026-11-27, tools/busyMinute.mjs:
 * the overlay set with innerHTML every frame, its whole SVG parsed and laid out again, was a fifth of the busy minute's
 * main thread and many of its slow frames).
 *
 * The marks are still written as SVG markup (src/ui/marks.ts and the rest are unchanged, so every mark looks as it did).
 * What changes is how the markup reaches the page: it is split into its shape (the markup with every number in an
 * attribute's value or a text taken out) and those numbers. A frame whose shape is the last frame's has only its numbers
 * written into the attributes and texts they belong to, each only when it changed: nothing parsed, only what moved
 * restyled. A frame whose shape differs (a mark appears or goes, a colour or a word changes) is parsed whole, once.
 *
 * @module
 */

/** A number in markup (a sign, digits, a fraction, an exponent). */
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
/** An attribute's value in double quotes, or a text between tags. */
const PART = /="([^"]*)"|>([^<]+)</g;
/** The markup's own escapes, undone for what is written into the page as a value. */
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };
const unescape = (s: string) => (s.includes('&') ? s.replace(/&(?:amp|lt|gt|quot|#39|apos);/g, e => ENTITIES[e]!) : s);

/** One value of the page fed by numbers: an attribute of an element, or a text; its markup's pieces round its numbers. */
interface Slot { el: Element; attr: string | null; text: Text | null; pieces: string[]; first: number; count: number; last: string }

/** Splits `markup` into its shape (each number a `\u0001`) and its numbers, in order. */
function split(markup: string, numbers: string[]): string {
  numbers.length = 0;
  return markup.replace(PART, (whole, value: string | undefined, text: string | undefined) => {
    // (Unescaped first: the page holds the values unescaped, and an escape such as &#39; has digits of its own.)
    const body = unescape(value ?? text!);
    if (!/\d/.test(body)) return whole;
    const shaped = body.replace(NUMBER, n => { numbers.push(n); return '\u0001'; });
    return value !== undefined ? `="${shaped}"` : `>${shaped}<`;
  });
}

/** For the checks (tools/retainCheck.mjs sets `window.__retainCheck` to { frames: 0, differ: 0 }): whether the page kept
 * alive equals the same markup parsed afresh. */
function checkOf(host: HTMLElement) {
  const probe = globalThis.document?.createElement('div');
  return (markup: string) => {
    const c = (globalThis as { __retainCheck?: { frames: number; differ: number; parsed?: number; first?: string } }).__retainCheck;
    if (!c || !probe) return;
    probe.innerHTML = markup;
    c.frames++;
    if (probe.innerHTML !== host.innerHTML) { c.differ++; c.first ??= `${host.innerHTML.slice(0, 300)} | ${probe.innerHTML.slice(0, 300)}`; }
  };
}

/** An overlay element `host` kept alive: `set(markup)` each frame. */
export function retainedSvg(host: HTMLElement) {
  let shape = '', slots: Slot[] = [];
  const numbers: string[] = [], check = checkOf(host);

  /** Binds the page's values fed by numbers, in the markup's order, after the host was parsed; returns how many numbers
   * they take. */
  const bind = () => {
    slots = [];
    let at = 0;
    const visit = (node: Node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        for (const a of Array.from(el.attributes)) {
          const pieces = a.value.split(NUMBER), count = pieces.length - 1;
          if (count > 0) { slots.push({ el, attr: a.name, text: null, pieces, first: at, count, last: a.value }); at += count; }
        }
        for (const c of Array.from(el.childNodes)) visit(c);
      } else if (node.nodeType === Node.TEXT_NODE) {
        const t = node as Text, pieces = t.data.split(NUMBER), count = pieces.length - 1;
        if (count > 0) { slots.push({ el: t.parentElement!, attr: null, text: t, pieces, first: at, count, last: t.data }); at += count; }
      }
    };
    for (const c of Array.from(host.childNodes)) visit(c);
    return at;
  };

  return {
    /** Shows `markup` (an `<svg>…</svg>` string) in the host. */
    set(markup: string) {
      const s = split(markup, numbers);
      if (s === shape) {
        for (const slot of slots) {
          let v = slot.pieces[0]!;
          for (let k = 0; k < slot.count; k++) v += numbers[slot.first + k]! + slot.pieces[k + 1]!;
          if (v === slot.last) continue;
          slot.last = v;
          if (slot.text) slot.text.data = v; else slot.el.setAttribute(slot.attr!, v);
        }
        check(markup);
        return;
      }
      host.innerHTML = markup;
      const c = (globalThis as { __retainCheck?: { parsed?: number; why?: string } }).__retainCheck;
      if (c) { c.parsed = (c.parsed ?? 0) + 1; if (shape && !c.why) { let k = 0; while (k < s.length && s[k] === shape[k]) k++; c.why = `${shape.slice(Math.max(0, k - 120), k + 80)} || ${s.slice(Math.max(0, k - 120), k + 80)}`; } }
      shape = s;
      // (Bound from the parsed page; if its numbers do not line up with the markup's (a value the parser changed), the
      // next frame parses again rather than writing a number where it does not belong.)
      if (bind() !== numbers.length) shape = '';
    },
  };
}
