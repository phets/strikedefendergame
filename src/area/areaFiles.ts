/**
 * The area packages' files by area id (a video game's ground: areas/<id>/, tools/bake): the files the rules read, the
 * ground grid and the roads, as URLs the build makes (vite.config.ts: data URLs in the plain build; files served from
 * the page's payload in the look's, tools/lookGame.mjs). A page fetches only the area its mission names (src/game/
 * loadArea.ts), so a second chapter's area costs nothing until it is played. The patches' and buildings' files, which
 * only the look draws, are src/render/core/patchFiles.ts's.
 *
 * @module
 */

/** The area played when none is named: Point Alpha, Geisa's (the first chapter's). */
export const DEFAULT_AREA = 'pointalpha-1985';

/** Every area's rule files, by path (a glob, so a package without one of them is no build error). */
const FILES = import.meta.glob<string>(['../../areas/*/ground.json', '../../areas/*/ground.bin', '../../areas/*/network.json', '../../areas/*/roads.json', '../../areas/*/houses.json', '../../areas/*/structures.json', '../../areas/*/water.json', '../../areas/*/border.json'], { query: '?url', import: 'default', eager: true });

/** The URL of area `id`'s file `name` (ground.json, ground.bin, network.json, roads.json, houses.json, structures.json, water.json, border.json), or none if it has none. */
export function areaFile(id: string, name: string): string | undefined {
  return FILES[`../../areas/${id}/${name}`];
}

/** The ids of the areas the game carries. */
export function areaIds(): string[] {
  return [...new Set(Object.keys(FILES).map(p => p.split('/')[3]!))].sort();
}
