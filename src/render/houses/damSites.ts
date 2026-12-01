/**
 * Where the Harz's dams stand (a video game; the owner on the Ecker dam, 2026-12-01: "Absolutely dreadful", the
 * terrain itself drawn as the wall): 3D Models' walls (assets/landmarks/ecker-dam-1985, oker-dam-1956, #372), each on
 * its patch at its crest's middle and height, read by the picture (dams.ts) and by the bake, which cuts the ground under
 * each model and fills its reservoir to its face (tools/bake/dams.ts). Pure data.
 *
 * @module
 */

/** A dam's model: its file in packed/ and its source in assets/, its root's name, its crest's middle (m, the area's
 * frame) and the crest's height (m NN: the model's origin), OSM's dam way, which of its nodes are the wall that holds
 * the water back (the rest stand on the ground or the water), and which never touch the ground's cut (NOT_CUT). */
export interface DamSite { file: string; source: string; root: string; crest: { x: number; y: number; z: number }; osm: number; holds: readonly string[]; notCut: readonly string[] }

/** The nodes of a dam's model that never touch the ground's cut: on the crest (the border's wall, its fence panel) or
 * on the shore (the Oker's winch house and its rails). */
export const NOT_CUT: readonly string[] = ['border', 'gdr_fence', 'winch_house', 'valve_house'];

/** The Ecker dam: its crest's middle the middle of OSM's crest walkway (path 26089120: 51.840803 N, 10.578921 E). */
export const ECKER: DamSite = { file: 'landmarks/ecker.glb', source: 'assets/landmarks/ecker-dam-1985/ecker.glb', root: 'eckerdam', crest: { x: -763, y: 6768.5, z: 559 }, osm: 32790672, holds: ['wall'], notCut: NOT_CUT };
/** The Oker dam: its crest's middle the model's own (extras.lat, lon: 51.8509285 N, 10.4584946 E). */
export const OKER: DamSite = { file: 'landmarks/oker.glb', source: 'assets/landmarks/oker-dam-1956/oker.glb', root: 'okerdam', crest: { x: -9057, y: 7895.7, z: 418.2 }, osm: 24866840, holds: ['wall', 'spillway'], notCut: NOT_CUT };

/** The patches that have a dam, by name. */
export const DAM_SITES: Readonly<Record<string, DamSite>> = { 'patch-eckerdam': ECKER, 'patch-okerdam': OKER };

