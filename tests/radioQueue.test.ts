/**
 * The radio's queue and its clips: one at a time, most urgent first, stale lines dropped, spacing, only priority 1
 * cuts; each event finds its own recorded lines, never the same twice running.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { RadioQueue, type RadioLine } from '../src/audio/radioQueue';
import { clipsFor, pickOf, placeKeyOf, type RadioEventLike } from '../src/audio/radioVoice';

const line = (is: string, priority: 1 | 2 | 3 | 4, t: number, speaker = 'hog-1'): RadioLine => ({ is, speaker, priority, t, event: null });

describe('the radio queue', () => {
  it('says the most urgent first, then waits for the line to end', () => {
    const q = new RadioQueue();
    q.push(line('checkIn', 3, 0)); q.push(line('weaponsAway', 2, 0, 'viper-1'));
    expect(q.next(0.1, false)?.line.is).toBe('weaponsAway');
    expect(q.next(0.2, true)).toBeNull();
    q.ended(1);
    expect(q.next(1.5, false)?.line.is).toBe('checkIn');
  });
  it('drops a line older than its life', () => {
    const q = new RadioQueue();
    q.push(line('weaponsAway', 2, 0));
    expect(q.next(2.5, false)).toBeNull();
  });
  it('spaces the same event from one speaker', () => {
    const q = new RadioQueue();
    q.push(line('takingFire', 1, 0)); q.push(line('takingFire', 1, 3)); q.push(line('takingFire', 1, 7));
    expect(q.next(0, false)?.line.t).toBe(0); q.ended(1);
    expect(q.next(7, false)?.line.t).toBe(7);
  });
  it('keeps a burst alive at x4: lives and gaps are real seconds', () => {
    const q = new RadioQueue();
    q.push(line('weaponsAway', 2, 0)); q.push(line('kills', 2, 0, 'viper-1'));
    expect(q.next(0, false, 4)?.line.is).toBe('weaponsAway');
    q.ended(6); // a 1.5 s clip heard at x4: 6 s of battle
    expect(q.next(6, false, 4)).toBeNull(); // the 0.4 s gap, in real time
    expect(q.next(8, false, 4)?.line.is).toBe('kills'); // 2 real s old, inside its 5 s life
  });
  it('drops a line older than its real life at x4', () => {
    const q = new RadioQueue();
    q.push(line('weaponsAway', 2, 0, 'hog-1')); q.next(0, true, 4);
    expect(q.next(9, false, 4)).toBeNull(); // 2.25 real s, past 2
  });
  it('spaces a speaker in real time at x4', () => {
    const q = new RadioQueue();
    q.next(0, false, 4);
    q.push(line('takingFire', 1, 0)); q.push(line('takingFire', 1, 20)); q.push(line('takingFire', 1, 25));
    expect(q.next(0, false, 4)?.line.t).toBe(0); q.ended(1);
    expect(q.next(25, false, 4)?.line.t).toBe(25); // 20 s of battle is 5 real s, inside 6; 25 is 6.25
  });
  it('lets only a priority 1 line cut one speaking', () => {
    const q = new RadioQueue();
    q.push(line('checkIn', 3, 0)); q.next(0, false);
    q.push(line('kills', 2, 0.5));
    expect(q.next(0.6, true)).toBeNull();
    q.push(line('takingFire', 1, 0.7));
    expect(q.next(0.8, true)).toMatchObject({ line: { is: 'takingFire' }, cut: true });
  });
});

describe('the radio clips', () => {
  const hog = { asset: 'hog-1', template: 'hog' };
  const ev = (o: Record<string, unknown>): RadioEventLike => ({ t: 0, priority: 2, by: hog, is: 'checkIn', ...o });
  const all = () => true;
  it('finds a speaker\'s own lines for an event', () => {
    const c = clipsFor(ev({ is: 'kills', n: 3 }), 'luebeck-1', all);
    expect(c.length).toBeGreaterThan(0);
    expect(c.every(x => x.speaker === 'hog' && x.id.startsWith('kills-3-'))).toBe(true);
  });
  it('finds the controller\'s line for a place and a wave', () => {
    expect(placeKeyOf('the post')).toBe('post');
    expect(clipsFor(ev({ by: 'control', is: 'underAttack', at: 'the post' }), 'luebeck-1', all)[0]?.id).toMatch(/^underAttack-post-\d$/);
    expect(clipsFor(ev({ by: 'control', is: 'waveIn', wave: 2 }), 'luebeck-1', all).map(c => c.id)).toEqual(['wave-luebeck-1-2']);
  });
  it('keeps each callsign voice', () => {
    expect(clipsFor(ev({ by: { ...hog, voice: 'hog11' } }), 'luebeck-1', all).length).toBeGreaterThan(0);
    expect(clipsFor(ev({ by: { ...hog, voice: 'hog13' } }), 'luebeck-1', all)).toEqual([]);
    expect(clipsFor(ev({ by: 'control', is: 'down', voice: 'hog11', template: 'hog' }), 'luebeck-1', all)[0]?.file).toMatch(/lost-hog11/);
  });
  it('says nothing for an event with no line', () => {
    expect(clipsFor(ev({ is: 'kills', n: 3 }), 'luebeck-1', () => false)).toEqual([]);
    expect(clipsFor(ev({ is: 'nothing' }), 'luebeck-1', all)).toEqual([]);
  });
  it('never says the same clip twice running when another exists', () => {
    const c = clipsFor(ev({ is: 'checkIn' }), 'luebeck-1', all);
    for (let k = 0; k < 20; k++) expect(pickOf(c, c[0]!.file)?.file).not.toBe(c[0]!.file);
  });
});
