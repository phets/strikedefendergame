/**
 * The patch's and the area's files the look's scene reads (a video game; the area package, src/area, and the patch's
 * own bake, tools/bake), and how they are fetched.
 *
 * @module
 */

import { placeFile, type Place } from '../../core/patchFiles';

/** The URLs of a place's files. */
export interface PatchUrls {
  patchJson: string; heights: string; weights: string; fields: string; edges: string; edges2: string; trees: string; plots: string; hedges: string;
  groundJson: string; groundBin: string; network: string; water: string; buildingsBin: string; buildingsJson: string;
}

/** The URLs of place `at`'s files. */
export function patchUrls(at: Place): PatchUrls {
  const file = (name: string) => placeFile(at, name);
  return {
    patchJson: file('patch.json'), heights: file('heights.bin'), weights: file('weights.bin'), fields: file('fields.bin'), edges: file('edges.bin'), edges2: file('edges2.bin'), trees: file('trees.bin'), plots: file('plots.bin'), hedges: file('hedges.bin'),
    groundJson: file('ground.json'), groundBin: file('ground.bin'), network: file('network.json'), water: file('water.json'), buildingsBin: file('buildings.bin'), buildingsJson: file('buildings.json'),
  };
}

/** A file's bytes. */
export const bytesOf = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

/** A JSON file, as `T`. */
export const jsonOf = async <T>(url: string): Promise<T> => (await (await fetch(url)).json()) as T;

/** Gunzips bytes. */
export async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
