/**
 * The mission baked into the look's one-file page (tools/lib/bakeMission.mjs): the owner's try-out link.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { bakeMission } from '../tools/lib/bakeMission.mjs';

describe('bakeMission', () => {
  const page = '<!doctype html><html><head><title>x</title></head><body></body></html>';
  it('puts the mission in the address first in the head, when the address names none', () => {
    const out = bakeMission(page, 'front-1');
    expect(out.startsWith('<!doctype html><html><head><script>')).toBe(true);
    expect(out).toContain(`u.searchParams.set('mission', "front-1")`);
    expect(out).toContain("if (!u.searchParams.has('mission'))");
    expect(out.replace(/<script>.*?<\/script>/, '')).toBe(page);
  });
  it('refuses what is not a mission id', () => {
    expect(() => bakeMission(page, '"><x')).toThrow();
  });
});
