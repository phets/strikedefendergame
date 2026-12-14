/**
 * The video game's tests: the ESC menu's battle actions (src/game/pauseMenu.ts; its volume's scale on OPTIONS: src/ui/board/boardLayout.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { addressWith, pauseActionsOf } from '../src/game/pauseMenu';
import { newClock } from '../src/rules/clock';
import { optionsSlide, scaleOf, scaleValue, VOLUME_STEPS } from '../src/ui/board/boardLayout';

// A video game's menu in play: what the pause panel's controls read and do, apart from the page.
describe('the pause panel', () => {
  it('snaps the sound’s tick to its eleven steps, held to the line’s ends', () => {
    const s = scaleOf(optionsSlide({ head: { left: '', right: '' }, volumeStep: 5, isMuted: false, aimPrediction: true, projectorLight: false }), 'volume')!, at = (share: number) => s.u0 + share * (s.u1 - s.u0);
    expect(scaleValue(s, at(0))).toBe(0);
    expect(scaleValue(s, at(170 / 320))).toBe(5);
    expect(scaleValue(s, at(1))).toBe(VOLUME_STEPS);
    expect(scaleValue(s, at(-0.2))).toBe(0);
    expect(scaleValue(s, at(2))).toBe(VOLUME_STEPS);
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
