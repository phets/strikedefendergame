/**
 * In the strike video game: the destructible bridges drawn as structures (src/render/destruction/bridgeSpans.ts): a
 * span's frame from its mission ends, and which of the Herrenbrücke's falls a drop brings.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { BRIDGE_MODELS, spanFrame } from '../../src/render/destruction/bridgeSpans';

describe('bridge spans', () => {
  const herrenbruecke = { id: 'herrenbruecke', from: [-6689, -3943] as const, to: [-5978, -3498] as const };

  it('stand on their span: the middle, the direction from its from to its to, the turn of its +X', () => {
    const f = spanFrame(herrenbruecke);
    expect(f.mx).toBeCloseTo(-6333.5);
    expect(f.my).toBeCloseTo(-3720.5);
    expect(Math.hypot(f.ux, f.uy)).toBeCloseTo(1);
    // (+X turned by `turn` about three's y points along the span: three's (cos, −sin) is the area's (cos, sin).)
    expect(Math.cos(f.turn)).toBeCloseTo(f.ux);
    expect(Math.sin(f.turn)).toBeCloseTo(f.uy);
  });

  it("fall by where the drop landed: the river's west half brings the west leaves only, anywhere else all four", () => {
    const m = BRIDGE_MODELS.herrenbruecke!;
    expect(m.fallAt(-70)).toBe('b');
    expect(m.fallAt(-20)).toBe('a');
    expect(m.fallAt(200)).toBe('a');
    expect(m.fallAt(-300)).toBe('a');
  });
});
