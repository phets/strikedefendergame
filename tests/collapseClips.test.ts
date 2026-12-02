/**
 * The collapse bakes carry the clips the game plays (a video game's destruction assets): every full collapse and
 * landmark fall in assets/destruction/house-collapse holds exactly one clip, named `collapse` (the clip
 * landmarkBakes.ts and collapse.ts play, and fail without), and every staged fall exactly its three,
 * `damaged`, `burning` and `collapse`. A bake once left a stale first clip beside the corrected one; the game played the
 * first, and the GRU's petals lay 0.6 m into the ground (fold.py, after #432).
 *
 * @module
 */
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

/** Every .glb under `dir`. */
const glbs = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? glbs(p) : p.endsWith('.glb') ? [p] : [];
});

/** The bakes: the archetypes' collapses and staged falls, the landmarks' and the bridges' (`<name>_collapse_<v>`);
 * not the standing models. */
const BAKES = [...glbs('assets/destruction/house-collapse'), ...glbs('assets/landmarks')].filter(p => /(collapse|staged)_[a-z](_far)?\.glb$/.test(p.replaceAll('\\', '/')));

describe('the collapse bakes\' clips', () => {
  it('finds the bakes', () => {
    expect(BAKES.length).toBeGreaterThan(50);
  });

  it('gives each bake only the clips the game plays', async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const wrong: string[] = [];
    for (const p of BAKES) {
      const names = (await io.read(p)).getRoot().listAnimations().map(a => a.getName());
      const staged = /staged_/.test(p);
      const ok = staged ? names.length === 3 && ['damaged', 'burning', 'collapse'].every(n => names.includes(n)) : names.length === 1 && names[0] === 'collapse';
      if (!ok) wrong.push(`${p}: ${names.join(', ')}`);
    }
    expect(wrong).toEqual([]);
  }, 120000);
});
