/**
 * The sand table's start key (a video game's chapter screen): its size and place on the table, and its lamp's states,
 * colours and blink (tableScene.ts builds and lights it).
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** The start key's size and place (x, z) on the table, all m. */
export const START_KEY = { size: 0.19, x: 1.28, z: 0.5 } as const;

/** The start key's lamp: its world not ready, ready, or a press kept until it is. */
export type StartLamp = 'dark' | 'lit' | 'blink';

/** The start lamp's colours: lit (cerise, the picked mission's), and dark (an unlit bulb). */
export const START_LAMP_LIT = new THREE.Color(2.2, 0.35, 0.9), START_LAMP_DARK = new THREE.Color(0.1, 0.07, 0.08);
/** How often a kept press blinks the lamp, Hz: `slow` with the world's build just begun, quickening to `fast` as it
 * nears ready; from `near` ready on, its light `brighter` times as bright. */
export const BLINK_HZ = { slow: 1, fast: 5, near: 0.85, brighter: 1.7 } as const;
