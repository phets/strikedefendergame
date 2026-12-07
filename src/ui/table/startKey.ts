/**
 * The start strip's lamp (a video game's chapter screen): its states and blink (tableScene.ts lights the strip on the
 * sign in focus).
 *
 * @module
 */
/** The start key's lamp: its world not ready, ready, or a press kept until it is. */
export type StartLamp = 'dark' | 'lit' | 'blink';

/** How often a kept press blinks the lamp, Hz: `slow` with the world's build just begun, quickening to `fast` as it
 * nears ready; from `near` ready on, its light `brighter` times as bright. */
export const BLINK_HZ = { slow: 1, fast: 5, near: 0.85, brighter: 1.7 } as const;
