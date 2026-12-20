/**
 * The video game's explosion VFX put together (drawn by booms.ts for every blast of a battle): the GPU particle layers
 * (blastLayers.ts: the white-hot core, the baked fireball and its hot puffs, the dark billows, the dust skirt, the
 * chunks and their landing puffs, the column; no sparks, embers or ground fires: the owner and the art director,
 * 2026-12-13)
 * and the ground's marks and flash (blastGround.ts: scorch, light splat, flash). The fire's light goes to the glare
 * (postChain.ts's `glow` attachment).
 *
 * Levels (the picture's settings): `full` everything; `lite` (the laptop's rungs) the thinning layers at LITE_SHARE of their
 * particles; `least` (the lowest rung) the core, the fireball, the billows, the skirt, the column and the ground's
 * marks, the rest off. The sheets are packed KTX2 (tools/bake/pack.ts: packed/fx), loaded before the view's
 * warm-up builds the layers' pipelines.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { ktx2Loader } from '../../core/ktx2';
import { createBlastGround, type GroundSpot } from './blastGround';
import { dirtAtlas } from './dirtAtlas';
import { offThread } from '../../core/workerPool';
import { BLAST_S, billows, chunks, column, core, fireball, hotPuffs, landingPuffs, skirt } from './blastLayers';
import { fxShare, createParticleLayer, setFxFrame, type FxSpot } from './gpuFx';
import type { HeightFn } from '../../types';

export { BLAST_S };

/** The detail drawn: everything, the laptop's share, or the least. */
type BlastLevel = 'full' | 'lite' | 'least';
/** The share of a thinning layer's particles drawn on the laptop's rungs and on the lowest. */
const LITE_SHARE = 0.5, LEAST_SHARE = 0.3;

/** The baked sheets: the fireball, the smoke puff, the looping flame; and the dirt atlas (dirtAtlas.ts, drawn at load). */
export interface BlastSheets { fire: THREE.Texture; smoke: THREE.Texture; flame: THREE.Texture; dirt: THREE.Texture }

/** The packed sheets' files by name (packed/fx/<name>.ktx2; none if packed/ was made before them). */
const FILES: Record<string, string> = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../../packed/fx/*.ktx2', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.ktx2$/g, ''), url]));

/** The sheets, loaded for `renderer` (a blank sheet, and a warning, for one not packed). */
export async function blastSheets(renderer: THREE.WebGPURenderer): Promise<BlastSheets> {
  // (The dirt atlas's texels drawn in a load worker while the sheets load; where there is none, here: the same.)
  const dirt = offThread('dirtAtlas', undefined).catch(() => undefined), loader = ktx2Loader(renderer);
  const load = async (name: string): Promise<THREE.Texture> => {
    const url = FILES[name];
    if (!url) { console.warn(`blasts: packed/fx/${name}.ktx2 missing (npm run pack:assets)`); const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; }
    const t = await loader.loadAsync(url);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const [fire, smoke, flame] = await Promise.all(['fire', 'smoke', 'flame'].map(load));
  return { fire: fire!, smoke: smoke!, flame: flame!, dirt: dirtAtlas(await dirt) };
}

/** The light the fire throws on the ground after the flash (0 to 1) at `age` s: the fireball's, short. (No ground
 * fires since the art director's review of 2026-12-13, so no flicker after it: ten bombs' fires lit a red-brown disc
 * round a stick for twelve seconds.) */
export const fireLight = (age: number) => (1 - Math.min(1, Math.max(0, (age - 0.1) / 1.4))) ** 1.5 * 0.9;

/** A blast as blasts.ts takes it: where (the area's frame, m; z its ground), when (game time, s), its seed, its
 * fireball's width, m; on water (`wet`), whether it still feeds its smoke column (`keepsColumn`: a wreck's pop afloat,
 * burning as a wreck on land does); with no ground fires (`noFires`: a vehicle's pop, its wreck's fires on the hull). */
interface BlastSpot extends GroundSpot { z: number; sparks?: number; keepsColumn?: boolean; noFires?: boolean }

/** The explosions' VFX, added to `scene`; `heightAt` the drawn ground; `sheets` the baked sheets (blastSheets). */
export function createBlasts(scene: THREE.Scene, heightAt: HeightFn, sheets: BlastSheets) {
  const ground = createBlastGround(scene, heightAt);
  const specs = { core: core(), hot: hotPuffs(), fire: fireball(sheets.fire), billows: billows(sheets.smoke), skirt: skirt(sheets.dirt), chunks: chunks(), landing: landingPuffs(sheets.dirt), column: column(sheets.smoke) };
  const layers = Object.fromEntries(Object.entries(specs).map(([k, s]) => [k, createParticleLayer(scene, s)])) as Record<keyof typeof specs, ReturnType<typeof createParticleLayer>>;
  /** The layers drawn at the least level. */
  const layerList = Object.values(layers);
  const LEAST = new Set<keyof typeof specs>(['core', 'fire', 'billows', 'skirt', 'column']);
  const spots: FxSpot[] = [];
  let used = 0, time = 0;
  return {
    /** Every mesh drawn (for the tests and the warm-up's count). */
    meshes: [...ground.meshes, ...layerList.map(L => L.mesh)],
    /** The detail drawn (the picture settings'). */
    setLevel(level: BlastLevel) {
      fxShare.value = level === 'full' ? 1 : level === 'lite' ? LITE_SHARE : LEAST_SHARE;
      for (const [k, L] of Object.entries(layers)) L.mesh.visible = level !== 'least' || LEAST.has(k as keyof typeof specs);
    },
    /** Begins a frame at game time `now`, seen from `camera` on a view `viewH` px tall. */
    begin(now: number, camera: THREE.PerspectiveCamera, viewH: number) {
      time = now;
      setFxFrame(now, camera, viewH);
      ground.begin();
      used = 0;
    },
    /** One blast `b`, seen from `camera`; `withFlash` its flash card. */
    add(b: BlastSpot, camera: THREE.Camera, withFlash = true) {
      const age = time - b.t;
      if (age < 0 || age > BLAST_S) return;
      ground.add(b, age, fireLight(age), Math.min(1, (BLAST_S - age) / 4), camera, withFlash);
      // (The spots reused frame to frame: no allocation.)
      const s = spots[used] ?? (spots[used] = { x: 0, y: 0, z: 0, t: 0, seed: 0, scale: 0, sparks: 1, wet: 0 });
      s.x = b.x; s.y = b.z; s.z = -b.y; s.t = b.t; s.seed = b.seed; s.scale = b.width; s.sparks = b.sparks ?? 1; s.wet = b.wet ? (b.keepsColumn ? 2 : 1) : b.noFires ? -1 : 0;
      used++;
    },
    /** Ends the frame: the blasts added sent to the GPU. */
    end() {
      for (const L of layerList) L.place(spots, time, used);
      ground.end();
    },
    dispose() { ground.dispose(); for (const L of layerList) L.dispose(); },
  };
}
