/**
 * Dumps Point Alpha's map features from the old game (the `merge` repository) into one raw JSON file, the area
 * baker's input (tools/bake/package.mjs makes the area package from it). The old game reads the map's sources and
 * builds its tiles in a browser; this opens it headless in its JTAC mode, waits for the battle area's six pinned
 * tiles to be complete (as merge's tools/pointAlphaGround.ts does for the height grid), and reads from each tile's
 * build: the roads, railways, rivers, streams and ditches as lines, the buildings' footprints, the places of worship,
 * the trees, and the ground mesh with each triangle's land class. Everything is moved into the area's frame (the shipped grid's: metres east and north of its centre,
 * equirectangular with its own kx, ky), so the package's files and its height grid agree.
 *
 * Run it from a merge checkout's heavy queue (a browser on the GPU):
 *   cd <merge> && npm run heavy -- --long --label area-dump -- node <this>/tools/bake/dump.mjs <merge> <out.json>
 * It only reads the old game; it changes nothing there.
 *
 * @module
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [merge, out] = process.argv.slice(2);
if (!merge || !out) throw new Error('usage: node dump.mjs <merge checkout> <out.json>');

/** How long the six pinned tiles may take to come in complete, ms (as merge's ground tool allows). */
const TILES_MS = 15 * 60_000;
/** The shipped grid's sidecar: its frame (centre, kx, ky) is the area's. */
const ground = JSON.parse(readFileSync(`${merge}/src/data/pointAlpha/ground.json`, 'utf8'));

const { openGame } = await import(pathToFileURL(`${merge}/tools/dev/game.mjs`).href);
const game = await openGame({ size: [1280, 720], label: 'area dump' });
try {
  await game.page.evaluate(() => window.__merge.openJtac());
  await game.page.waitForFunction(() => window.__merge.pinnedTiles().isReady, null, { timeout: TILES_MS, polling: 1000 });
  const builds = await game.page.evaluate(() => window.__merge.pinnedBuilds());
  const broken = builds.filter(b => !b.roads || b.light || !b.attribution.some(a => a.includes('Land cover')));
  if (builds.length !== 6 || broken.length) throw new Error(`the pinned tiles are not whole: ${JSON.stringify(builds.map(b => [b.key, b.roads, b.light]))}`);
  const tiles = await game.page.evaluate(readTiles, { frame: ground.frame, keys: builds.map(b => b.key) });
  writeFileSync(out, JSON.stringify({ made: new Date().toISOString(), frame: ground.frame, grid: ground.grid, sources: ground.sources, tiles }));
  console.log(`dumped ${tiles.length} tiles: ${tiles.map(t => `${t.key} ${t.lines.length} lines, ${t.buildings.length} buildings`).join('; ')}`);
} finally {
  await game.close();
}

/**
 * In the page: each pinned tile's lines, buildings, worship points and trees, moved from the tile's own frame into
 * the area's (`frame`), as plain arrays (x, y, z triples; footprints as x, y pairs).
 */
async function readTiles({ frame, keys }) {
  const { shownKey } = await import('/src/game/tileGround.ts'), { LocalProjection } = await import('/src/terrain/geo.ts');
  // A build's trees (x, y, z, scale each): positions moved by `move3`, their scales and kinds. Inside: the page has
  // only this function's own code.
  const treesOf = (t, move3) => {
    const xyz = [], scale = [];
    for (let k = 0; k < t.trees.length; k += 4) { xyz.push(t.trees[k], t.trees[k + 1], t.trees[k + 2]); scale.push(t.trees[k + 3]); }
    return { pts: move3(xyz), scale, kinds: Array.from(t.treeKinds) };
  };
  const out = [];
  for (const key of keys) {
    const [i, j] = key.split(',').map(Number), s = window.__merge.tiles.shown.get(shownKey('detail', { i, j })), b = s?.build;
    if (!b) throw new Error(`tile ${key} has no build on screen`);
    const c = b.centre, { kx, ky } = new LocalProjection(c);
    // The tile's frame to the area's: through latitude and longitude, both equirectangular.
    const X = x => (c.lon + x / kx - frame.centre.lon) * frame.kx, Y = y => (c.lat + y / ky - frame.centre.lat) * frame.ky;
    const move3 = p => { const o = []; for (let k = 0; k < p.length; k += 3) o.push(X(p[k]), Y(p[k + 1]), p[k + 2]); return o; };
    const lines = b.lines.filter(l => l.kind !== 'marking').map(l => ({ kind: l.kind, cls: l.cls, width: l.width, bridge: l.bridge, surface: l.surface, pts: move3(l.pts) }));
    const B = b.buildings, buildings = [];
    for (let n = 0; n < B.count; n++) {
      const ring = [];
      for (let k = B.offsets[n]; k < B.offsets[n + 1]; k++) ring.push(X(B.pts[2 * k]), Y(B.pts[2 * k + 1]));
      buildings.push({ ring, base: B.base[n], top: B.top[n], roof: B.roof[n] });
    }
    // The ground mesh: its vertices moved, its triangles and each one's land class (terrain/types.ts Face) as built,
    // whose edges follow the land cover's own (the 30 m grid's classes are cells).
    const mesh = { vertices: move3(Array.from(b.vertices)), triangles: Array.from(b.triangles), faces: Array.from(b.faces) };
    out.push({ key, centre: c, size: b.size, attribution: b.attribution, lines, buildings, worship: b.worship ? move3(b.worship) : [], trees: treesOf(b, move3), mesh });
  }
  return out;
}
