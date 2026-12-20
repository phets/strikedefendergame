/**
 * The chapter screen's shared uniforms (a video game's map room of sand tables, tableScreen.ts): the values its post
 * chain (tableChain.ts) reads every frame and the screen moves (the dive's landing, the world's fade, the tree's focus).
 * Module-level on purpose: one chain is built at a time, and each build reads these same nodes.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

/** The tilt-shift's blur on the table and in the battle (px at 720 p). None on the table (the owner, 2026-12-19:
 * "keep it only for the battle"): the dive grows it from 0 to the battle's as it lands. */
export const TILT = { table: 0, battle: 4 } as const;
/** The lamp's share of the world's light (1 on the table, 0 landed). */
export const LAMP_SHARE = uniform(1);
/** The table's tilt-shift blur now (px at 720 p). */
export const TABLE_BLUR = uniform(TILT.table as number);
/** The world laid in: its ground's middle (three's x and z, m) and half side. */
export const REACH = uniform(new THREE.Vector3(0, 0, 1e9));
/** How much of the world laid in is drawn over the table's bake (0 to 1). */
export const WORLD_FADE = uniform(0);
/** The world laid in's light on the table matched to the bake's round and under it, per channel: the table's world, lit
 * by its own day and the lamp, came out about a third as bright and greener than the bake it replaces (the owner's
 * "in the final stage the lighting is wrong", 2026-12-19); measured over the same pixels of the two in the operations room (their mean linear colour matched per channel,
 * 2026-12-19): the bake's tone kept, the world's detail laid in. Both lit by the same lamp, so no room's own. */
export const WORLD_MATCH = uniform(new THREE.Vector3(4.15, 3.5, 3.2));
