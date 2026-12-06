/**
 * The typed `strike:*` bus (src/contract/events.ts): a sent event reaches its listeners with its detail, a bare one
 * goes as a plain Event, and `once` and a target are honoured.
 *
 * @module
 */
import { afterEach, describe, expect, it } from 'vitest';
import { emitStrike, onStrike } from '../src/contract/events';

const page = globalThis as { window?: unknown };
afterEach(() => { delete page.window; });

describe('the strike events', () => {
  it('hands a listener the detail sent', () => {
    const win = new EventTarget();
    page.window = win;
    const heard: unknown[] = [];
    onStrike('strike:watch', d => heard.push(d));
    emitStrike('strike:watch', { part: 'countdown', seconds: 3 });
    expect(heard).toEqual([{ part: 'countdown', seconds: 3 }]);
  });

  it('sends a bare event as a plain Event, as the page did', () => {
    const win = new EventTarget();
    page.window = win;
    const types: string[] = [];
    win.addEventListener('strike:refused', e => types.push(`${e.type}:${e instanceof CustomEvent}`));
    emitStrike('strike:refused');
    expect(types).toEqual(['strike:refused:false']);
  });

  it('listens once, and on the target given', () => {
    page.window = new EventTarget();
    const other = new EventTarget();
    let landed = 0, onOther = 0;
    onStrike('strike:landed', () => landed++, { once: true });
    onStrike('strike:seat', () => onOther++, { target: other });
    emitStrike('strike:landed', { at: 1 });
    emitStrike('strike:landed', { at: 2 });
    emitStrike('strike:seat');
    other.dispatchEvent(new Event('strike:seat'));
    expect(landed).toBe(1);
    expect(onOther).toBe(1);
  });
});
