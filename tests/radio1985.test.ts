/**
 * The 1985 radio (in the strike video game), `?radio=1985`: its node graph is built only under the switch (today's
 * set otherwise, unchanged), its band is 300 Hz to 3 kHz, each call is keyed with a click, a hiss under the voice
 * and a squelch tail of 150-250 ms, and a new call cuts the one keyed instead of playing over it. Traced through a
 * recording fake context (no sound).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { makeRadioSet, RadioSet } from '../src/audio/radioVoice';
import { RADIO_1985, Radio1985Set } from '../src/audio/radio1985';

/** An AudioParam's fake: its value and its scheduled calls. */
function fakeParam(value = 1) {
  const calls: [string, number, number][] = [];
  const p = { value, calls, setValueAtTime: (v: number, t: number) => { calls.push(['set', v, t]); return p; }, linearRampToValueAtTime: (v: number, t: number) => { calls.push(['ramp', v, t]); return p; }, exponentialRampToValueAtTime: (v: number, t: number) => { calls.push(['exp', v, t]); return p; }, setTargetAtTime: (v: number, t: number) => { calls.push(['target', v, t]); return p; } };
  return p;
}

/** A node's fake: its kind, what it connects to, and (for a source) its start and stop. */
interface FakeNode { kind: string; to: FakeNode[]; type?: string; frequency?: ReturnType<typeof fakeParam>; gain?: ReturnType<typeof fakeParam>; buffer?: { duration: number } | null; startAt?: number; stopAt?: number; onended?: (() => void) | null; [k: string]: unknown }

/** A recording fake of a BaseAudioContext: every node made is kept in `nodes`. */
function fakeCtx() {
  const nodes: FakeNode[] = [];
  const node = (kind: string, extra: Partial<FakeNode> = {}): FakeNode => {
    const n: FakeNode = { kind, to: [], connect: (d: FakeNode) => { n.to.push(d); return d; }, disconnect: () => { n.to = []; }, ...extra };
    nodes.push(n);
    return n;
  };
  const ctx = {
    currentTime: 1, sampleRate: 8000, nodes,
    createGain: () => node('gain', { gain: fakeParam(1) }),
    createWaveShaper: () => node('shaper', { curve: null }),
    createBiquadFilter: () => node('filter', { type: 'lowpass', frequency: fakeParam(350), Q: fakeParam(1) }),
    createBufferSource: () => { const s = node('source', { buffer: null, loop: false, playbackRate: fakeParam(1), onended: null }); s.start = (t: number) => { s.startAt = t; }; s.stop = (t: number) => { s.stopAt = t; }; return s; },
    createBuffer: (_ch: number, n: number, rate: number) => { const d = new Float32Array(n); return { duration: n / rate, length: n, getChannelData: () => d }; },
  };
  return ctx;
}

const asCtx = (c: ReturnType<typeof fakeCtx>) => c as unknown as BaseAudioContext;
const filters = (c: ReturnType<typeof fakeCtx>) => c.nodes.filter(n => n.kind === 'filter').map(n => `${n.type}@${n.frequency!.value}`);

describe('the 1985 radio switch', () => {
  it('builds today\'s set without the switch, and the 1985 graph only with it', () => {
    for (const style of [null, '', 'today', '1986']) {
      const c = fakeCtx(), set = makeRadioSet(asCtx(c), c.createGain() as unknown as AudioNode, style);
      expect(set).toBeInstanceOf(RadioSet);
      expect(filters(c)).toEqual(['highpass@300', 'lowpass@3000', 'highpass@280', 'lowpass@3400']);
    }
    const c = fakeCtx(), set = makeRadioSet(asCtx(c), c.createGain() as unknown as AudioNode, '1985');
    expect(set).toBeInstanceOf(Radio1985Set);
    expect(filters(c)).toEqual(['highpass@300', 'highpass@300', 'lowpass@3000', 'lowpass@3000', 'highpass@300', 'lowpass@3000']);
    expect(c.nodes.filter(n => n.kind === 'shaper')).toHaveLength(1);
  });

  it('chains the band, the saturation and the band again into the output', () => {
    const c = fakeCtx(), out = c.createGain();
    new Radio1985Set(asCtx(c), out as unknown as AudioNode);
    const input = c.nodes[1]!, path: string[] = [];
    for (let n: FakeNode | undefined = input; n && n !== out; n = n.to[0]) path.push(n.kind === 'filter' ? n.type! : n.kind);
    expect(path).toEqual(['gain', 'highpass', 'highpass', 'lowpass', 'lowpass', 'gain', 'shaper', 'highpass', 'lowpass', 'gain']);
  });
});

describe('a call on the 1985 set', () => {
  const say = () => {
    const c = fakeCtx(), set = new Radio1985Set(asCtx(c), c.createGain() as unknown as AudioNode), before = c.nodes.length;
    const buf = { duration: 2 } as AudioBuffer, ended: number[] = [];
    const lenS = set.say(buf, () => ended.push(1));
    return { c, set, made: c.nodes.slice(before), lenS, ended };
  };

  it('keys a click, then the voice, a hiss under it, and a squelch tail of 150-250 ms', () => {
    const { made, lenS } = say(), sources = made.filter(n => n.kind === 'source');
    const [click, voice, hiss] = sources;
    expect(sources).toHaveLength(3);
    expect(click!.startAt).toBeLessThan(voice!.startAt!);
    const releaseS = voice!.startAt! + 2, tailS = hiss!.stopAt! - releaseS;
    expect(tailS).toBeGreaterThanOrEqual(0.15); expect(tailS).toBeLessThanOrEqual(0.25);
    expect(RADIO_1985.tailS).toBeGreaterThanOrEqual(0.15); expect(RADIO_1985.tailS).toBeLessThanOrEqual(0.25);
    expect(hiss!.loop).toBe(true);
    // The hiss: quiet under the voice, louder in the tail.
    const hissGain = hiss!.to[0]!.gain!.calls;
    expect(hissGain).toContainEqual(['set', RADIO_1985.bedLevel, click!.startAt]);
    expect(hissGain.some(([k, v, t]) => k === 'ramp' && v === RADIO_1985.tailLevel && t > releaseS)).toBe(true);
    expect(lenS).toBeCloseTo(hiss!.stopAt! - 1, 5);
  });

  it('is still speaking through its tail, and ends once the tail has died', () => {
    const { set, made, ended } = say(), hiss = made.filter(n => n.kind === 'source')[2]!;
    expect(set.isSpeaking).toBe(true);
    hiss.onended!();
    expect(set.isSpeaking).toBe(false);
    expect(ended).toEqual([1]);
  });

  it('never plays over itself: a new call stops every source of the one keyed', () => {
    const { c, set, made, ended } = say(), first = made.filter(n => n.kind === 'source');
    set.say({ duration: 1 } as AudioBuffer, () => {});
    for (const s of first) expect(s.stopAt).toBeLessThanOrEqual(c.currentTime + 0.05);
    first[2]!.onended!();
    expect(ended).toEqual([]);
    expect(set.isSpeaking).toBe(true);
  });
});
