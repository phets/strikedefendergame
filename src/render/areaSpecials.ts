/**
 * What a patch of the video game's map has of its own beyond its area package, by patch: its summit (summit.ts), its
 * landmark set (landmarkSet.ts), its town's hand-placed landmark and old town (village.ts) and its landmarks' baked
 * collapses (landmarkBakes.ts), its dam (src/render/flood/). A new patch with any of these is one entry here (and its packed files); a patch without
 * any needs none.
 *
 * @module
 */

import type { Summit } from './houses/summit';
import type { LandmarkSet } from './houses/landmarkSet';
import type { Town } from './houses/village';
import type { DrawnDam } from './flood/floodLayer';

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
  /** Its dam, drawn over the ground's bank and breached by the rules (src/render/flood/). */
  readonly dam?: DrawnDam;
  /** The area's buildings that did not stand in 1985 (their indices in buildings.json): not drawn on this patch. Its
   * bake leaves their plots out too (tools/bake/areas/<area>.tables.json `notBuilt`). */
  readonly notBuilt?: readonly number[];
  /** Its stretch of the inner-German border: the address of the border kit's course (assets/props/border, written by
   * its tools/course.py), drawn by borderCourse.ts. */
  readonly border?: string;
}

/** Geisa's own pieces: its first table's, and the campaign's big table's round it (patch-geisa-wide). */
const GEISA_OWN: AreaSpecials = {
  // Geisa's church (assets/landmarks/geisa-church README: its origin, its ground and the area package's ring), the old
  // town's middle.
  town: {
    landmark: { file: 'landmarks/geisa_church.glb', x: 705, y: -4459, ground: 293.8, clear: 20, ring: [[13, -8.2], [-10.8, -7.8], [-10.8, -2.1], [-17.9, -2.1], [-17.6, 5.1], [-10.4, 4.7], [-10.4, 7.7], [13.4, 7.3], [13.4, 3.5], [14.2, 3.5], [17.6, 0.1], [17.6, -5.2]] },
    oldTown: { x: 705, y: -4459 },
  },
  landmarkBakes: { church: 'geisa-church' },
};

/** The patches' own pieces, by patch name. */
export const AREA_SPECIALS: Readonly<Record<string, AreaSpecials>> = {
  'patch-geisa': GEISA_OWN,
  // (The memorial's house on the road cut, of 2003: in 1985 the fence stood there.) Observation Post Alpha's camp of
  // 1985 (assets/landmarks/op-alpha) in place of the map's buildings 30721 to 30750, and the border's fence, control
  // strip, pillars and towers (assets/props/border/geisa_course.json).
  'patch-geisa-wide': {
    ...GEISA_OWN,
    notBuilt: [32302],
    landmarks: { file: 'landmarks/op_alpha.glb', root: 'op_alpha', origin: { x: -540, y: -3430 } },
    border: new URL('../../assets/props/border/geisa_course.json', import.meta.url).href,
  },
  'patch-andreasberg': {
    // The Martini-Kirche of Sankt Andreasberg and its bell tower (51.7094996 N, 10.5192144 E, by the harz-1985 frame
    // round 51.78 N, 10.59 E).
    landmarks: { file: 'landmarks/andreasberg_church.glb', root: 'martinikirche', origin: { x: -4875.11, y: -7848.07 } },
    landmarkBakes: { church: 'andreasberg-church' },
  },
  'patch-eckerdam': {
    // The Ecker dam (DAM, harz-2): its crest along the top of the bank the survey's model has for its wall (fitted to
    // the bank's steep face, 2026-12-08), its road 3.3 m over the lake (553.7 m NN); the footprint the flood's solver
    // cut at the breach (tools/flood/damBreak.py on branch proto/flood: OpenStreetMap way 32790672, padded 25 m, down to
    // the valley's floor at 506 m NN), which the flood table's depths stand on.
    dam: {
      crest: [[-815.8, 6707.5], [-805.4, 6718.6], [-783.6, 6740.5], [-762.7, 6762.8], [-743.6, 6786.2], [-725.3, 6810.2], [-708.7, 6835.1], [-700.7, 6853.7], [-697.1, 6863.3]],
      top: 557,
      level: 553.7,
      footprint: [[-824.4, 6692.5], [-835.1, 6679.4], [-836.4, 6680.8], [-837.5, 6682.1], [-833.6, 6687], [-821.7, 6711.4], [-809.5, 6750.8], [-779.5, 6807.4], [-766.7, 6821], [-719.1, 6842.8], [-704.9, 6849.5], [-692.1, 6853.8], [-689.9, 6851.4], [-695.8, 6845.3], [-724, 6811.1], [-739.7, 6793.1], [-732.4, 6786.8], [-736.2, 6782.4], [-741.5, 6776], [-748.8, 6782], [-776.6, 6749.4], [-802.8, 6718.4], [-824.4, 6692.5]],
      pad: 25,
      floor: 506,
      // The valve house at the face's foot: the map's building there (buildings.json 17326), drawn by the dam's model.
      valve: [-777.4, 6815.6],
    },
  },
  'patch-brocken': {
    // The Brocken's summit (harz-1985: 51.7991 N, 10.6156 E, the README's stone, by tools/bake/openArea.ts's frame round
    // 51.78 N, 10.59 E).
    summit: { file: 'landmarks/brocken.glb', stone: { x: 1763.1, y: 2126.2 } },
    // (Every building of it, the new tower, the HVA's mast and the Soviet station's dome too.)
    landmarkBakes: Object.fromEntries(['station', 'post', 'weather', 'moschee', 'wolkenhaeuschen', 'oldtower', 'newtower', 'hvamast', 'gru'].map(n => [`summit:${n}`, `brocken-${n}`])),
  },
};
