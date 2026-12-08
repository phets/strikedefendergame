/**
 * The dam-break floods the missions name (a video game's rules: src/rules/dam.ts), by name: each its area's baked
 * table (tools/bake/floodRules.ts), a few thousand cells, read once with the missions.
 *
 * @module
 */
import ecker from '../../areas/harz-1985/flood-ecker.json';
import type { FloodFile } from '../rules/dam';

/** The floods by name (a mission's `dam.flood`). */
export const FLOODS: Record<string, FloodFile> = { ecker: ecker as unknown as FloodFile };
