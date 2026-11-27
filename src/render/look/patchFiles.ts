/**
 * The files the look draws a mission's place from (a video game's look view): its area's buildings and road network,
 * and its hi-fi patch's files (areas/<area>/<patch>/, tools/bake/patch.ts), by area and patch id, as URLs the look's
 * build serves from its payload (tools/lookGame.mjs: each area other than the first chapter's in a payload of its own,
 * read only when that area is played). The rules' files are src/area/areaFiles.ts's.
 *
 * @module
 */
import { areaFile, DEFAULT_AREA } from '../../area/areaFiles';

/** Where the look is drawn: an area and one of its patches. */
export interface Place { area: string; patch: string }

/** The place drawn when none is named: Geisa's patch of Point Alpha (the first chapter's). */
export const DEFAULT_PLACE: Place = { area: DEFAULT_AREA, patch: 'patch-geisa' };

/** Every area's buildings and every patch's files, by path. */
const FILES = import.meta.glob<string>(['../../../areas/*/buildings.bin', '../../../areas/*/buildings.json', '../../../areas/*/patch-*/*'], { query: '?url', import: 'default', eager: true });

/** The URL of a file of place `p`: its area's (`buildings.bin`, `buildings.json`, `network.json`, `ground.json`,
 * `ground.bin`) or its patch's (`patch.json`, `heights.bin`, ... ), or an error naming what is missing. */
export function placeFile(p: Place, name: string): string {
  const url = FILES[`../../../areas/${p.area}/${p.patch}/${name}`] ?? FILES[`../../../areas/${p.area}/${name}`] ?? areaFile(p.area, name);
  if (!url) throw new Error(`the place ${p.area}/${p.patch} has no ${name}`);
  return url;
}
