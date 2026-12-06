/**
 * What a patch of the video game's map has of its own beyond its area package, by patch: its summit (summit.ts), its
 * landmark set (landmarkSet.ts), its town's hand-placed landmark and old town (village.ts) and its landmarks' baked
 * collapses (landmarkBakes.ts). A new patch with any of these is one entry here (and its packed files); a patch without
 * any needs none.
 *
 * @module
 */

import type { Summit } from './houses/summit';
import type { LandmarkSet } from './houses/landmarkSet';
import type { Town } from './houses/village';

/** A patch's own pieces, each optional. */
interface AreaSpecials {
  /** Its summit: its model and its stone's place. */
  readonly summit?: Summit;
  /** Its landmarks from one model, standing in for the map's buildings. */
  readonly landmarks?: LandmarkSet;
  /** Its town (its landmark and old town's middle), when not the bake's own (patch.json `oldTown`). */
  readonly town?: Town;
  /** Its landmarks' baked collapses by landmark name (landmarkFall.ts's: `church`, `summit:<node>`), each under
   * packed/destruction/landmarks as `<bake>_<v>.glb`. */
  readonly landmarkBakes?: Readonly<Record<string, string>>;
}

/** The patches' own pieces, by patch name. */
export const AREA_SPECIALS: Readonly<Record<string, AreaSpecials>> = {
  'patch-geisa': {
    // Geisa's church (assets/landmarks/geisa-church README: its origin, its ground and the area package's ring), the old
    // town's middle.
    town: {
      landmark: { file: 'landmarks/geisa_church.glb', x: 705, y: -4459, ground: 293.8, clear: 20, ring: [[13, -8.2], [-10.8, -7.8], [-10.8, -2.1], [-17.9, -2.1], [-17.6, 5.1], [-10.4, 4.7], [-10.4, 7.7], [13.4, 7.3], [13.4, 3.5], [14.2, 3.5], [17.6, 0.1], [17.6, -5.2]] },
      oldTown: { x: 705, y: -4459 },
    },
    landmarkBakes: { church: 'geisa-church' },
  },
  'patch-andreasberg': {
    // The Martini-Kirche of Sankt Andreasberg and its bell tower (51.7094996 N, 10.5192144 E, by the harz-1985 frame
    // round 51.78 N, 10.59 E).
    landmarks: { file: 'landmarks/andreasberg_church.glb', root: 'martinikirche', origin: { x: -4875.11, y: -7848.07 } },
    landmarkBakes: { church: 'andreasberg-church' },
  },
  'patch-brocken': {
    // The Brocken's summit (harz-1985: 51.7991 N, 10.6156 E, the README's stone, by tools/bake/openArea.ts's frame round
    // 51.78 N, 10.59 E).
    summit: { file: 'landmarks/brocken.glb', stone: { x: 1763.1, y: 2126.2 } },
    // (Every building of it, the new tower, the HVA's mast and the Soviet station's dome too.)
    landmarkBakes: Object.fromEntries(['station', 'post', 'weather', 'moschee', 'wolkenhaeuschen', 'oldtower', 'newtower', 'hvamast', 'gru'].map(n => [`summit:${n}`, `brocken-${n}`])),
  },
};
