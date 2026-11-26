import { describe, expect, it } from 'vitest';
import { addressWith, LEVEL_RUNGS, levelOf, pauseActionsOf } from '../src/game/pauseMenu';
import { newClock } from '../src/rules/clock';
import { stepAt, VOLUME_STEPS } from '../src/ui/pausePanel';

// A video game's menu in play: what the pause panel's controls read and do, apart from the page.
describe('the pause panel', () => {
  it('snaps the sound’s lever to its eleven ticks, held to the slot’s ends', () => {
    expect(stepAt(0, 320)).toBe(0);
    expect(stepAt(170, 320)).toBe(5);
    expect(stepAt(320, 320)).toBe(VOLUME_STEPS);
    expect(stepAt(-40, 320)).toBe(0);
    expect(stepAt(900, 320)).toBe(VOLUME_STEPS);
  });
  it('lights no picture level while the game chooses by itself, else the one the address holds', () => {
    expect(levelOf('?mission=free')).toBeNull();
    LEVEL_RUNGS.forEach((rung, k) => expect(levelOf(`?mission=free&rung=${rung}`)).toBe(k));
    expect(levelOf('?rung=4')).toBe(0);
    expect(levelOf('?rung=1')).toBe(2);
  });
  it('changes one parameter of the address and keeps the others', () => {
    expect(addressWith('file:///game.html?mission=free&cash=5000', 'rung', '3')).toBe('file:///game.html?mission=free&cash=5000&rung=3');
    expect(addressWith('file:///game.html?mission=m1&rung=3', 'mission', null)).toBe('file:///game.html?rung=3');
  });
  it('holds the game when it opens, lets it run to go on, and hands the sound to the audio', () => {
    const clock = newClock(), sound = { volume: 0.8, isMuted: false, setVolume(v: number) { this.volume = v; }, setMuted(m: boolean) { this.isMuted = m; } };
    const actions = pauseActionsOf(sound, clock);
    actions.hold();
    expect(clock.isPaused).toBe(true);
    actions.resume();
    expect(clock.isPaused).toBe(false);
    actions.setVolume(0.3);
    actions.setMuted(true);
    expect([actions.volume(), actions.isMuted()]).toEqual([0.3, true]);
  });
});
