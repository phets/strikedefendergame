/**
 * The video game's tests: the moving front's flow marks (src/ui/frontMarks.ts): which mark each stretch's flow wears.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { flowMarkOf } from '../src/ui/frontMarks';
import { PHOSPHOR } from '../src/ui/styles/console';

describe('the front’s flow marks', () => {
  it('green chevrons forward, amber bars standing, red chevrons back', () => {
    expect(flowMarkOf(1)).toEqual({ kind: 'chevrons', toward: 1, rgb: PHOSPHOR.green });
    expect(flowMarkOf(0)).toEqual({ kind: 'bars', toward: 0, rgb: PHOSPHOR.amber });
    expect(flowMarkOf(-1)).toEqual({ kind: 'chevrons', toward: -1, rgb: PHOSPHOR.red });
  });
});
