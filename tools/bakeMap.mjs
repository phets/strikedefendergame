/**
 * The chapter map baked from the area's own data (a video game's chapter screen): the real place as a small vector
 * drawing, read by src/ui/outer/outerScreens.ts. From the chapter's area package (chapter.json `area`, under areas/):
 * the ground grid's heights as contour lines, its built-up cells, its sea and lakes, the road network's major and minor
 * roads, the rivers and streams. Run by hand, from the repository's root, when the area or the cut changes; its output
 * is committed:
 *
 *   node tools/bakeMap.mjs [chapter [area patch]]       writes src/ui/outer/maps/<chapter>.svg and <chapter>.json
 *
 * (chapter: a folder of src/missions, geisa when none.) The cut is drawn 1172 x 570 units (the situation screen's
 * shape), north up, round its middle: Geisa's 4800 m wide round its patch's middle (a little west and north, so every
 * entry and the position lie well inside); another chapter's as its chapter.json `map` says ({ at: [x, y], width }, m
 * in the area's frame), else round its patch. Coordinates are whole units; a line shorter than a few units is left out.
 * Beside the drawing, <chapter>.json says where the cut lies (so a place of the area can be put on the drawing), where
 * the position held is, and for every entry of the chapter's missions the road from it to the position, as the columns
 * drive it (the shortest way over the network).
 *
 * @module
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const NAME = process.argv[2] ?? 'geisa', CHAPTER = `src/missions/${NAME}`, OUT = `src/ui/outer/maps/${NAME}.svg`, META = `src/ui/outer/maps/${NAME}.json`;
// (A chapter not yet written: its area and patch as the next two arguments, with no missions' roads.)
const chapterFile = existsSync(`${CHAPTER}/chapter.json`) ? JSON.parse(readFileSync(`${CHAPTER}/chapter.json`, 'utf8')) : { area: process.argv[3], patch: process.argv[4], missions: [] };
const AREA = `areas/${chapterFile.area}`;
const patch = JSON.parse(readFileSync(`${AREA}/${chapterFile.patch}/patch.json`, 'utf8')).box;
// (A chapter's file may give its cut; else its area's bake config, tools/bake/areas/<area>.json, may.)
const areaConfig = existsSync(`tools/bake/areas/${chapterFile.area}.json`) ? JSON.parse(readFileSync(`tools/bake/areas/${chapterFile.area}.json`, 'utf8')) : {};
chapterFile.map ??= areaConfig.map;
const isGeisa = NAME === 'geisa', WIDTH_M = chapterFile.map?.width ?? 4800;
const W = 1172, H = 570, M_PER_UNIT = WIDTH_M / W;
const [cx, cy] = chapterFile.map?.at ?? (isGeisa ? [patch.x0 + patch.size / 2 - 200, patch.y0 + patch.size / 2 + 46] : [patch.x0 + (patch.w ?? patch.size) / 2, patch.y0 + (patch.h ?? patch.size) / 2]);
const x0 = cx - (W * M_PER_UNIT) / 2, y1 = cy + (H * M_PER_UNIT) / 2;
/** A place of the area (m east, m north) on the drawing. */
const at = (x, y) => [Math.round((x - x0) / M_PER_UNIT), Math.round((y1 - y) / M_PER_UNIT)];
const inside = ([u, v]) => u >= -20 && u <= W + 20 && v >= -20 && v <= H + 20;

/** A polyline's path data: its points on the drawing, those that do not move a unit dropped; none if it lies outside
 * or is shorter than `least` units. */
function pathOf(pts, least = 6) {
  const on = pts.map(([x, y]) => at(x, y)), kept = [];
  if (!on.some(inside)) return '';
  for (const p of on) { const q = kept[kept.length - 1]; if (!q || Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) >= 2) kept.push(p); }
  let length = 0;
  for (let k = 1; k < kept.length; k++) length += Math.hypot(kept[k][0] - kept[k - 1][0], kept[k][1] - kept[k - 1][1]);
  if (kept.length < 2 || length < least) return '';
  return `M${kept[0][0]} ${kept[0][1]}` + kept.slice(1).map((p, k) => `l${p[0] - kept[k][0]} ${p[1] - kept[k][1]}`).join('');
}

// The roads and the water.
const net = JSON.parse(readFileSync(`${AREA}/network.json`, 'utf8')), water = JSON.parse(readFileSync(`${AREA}/water.json`, 'utf8'));
const roads = cls => net.roads.filter(r => cls.includes(r.cls)).map(r => pathOf(r.pts)).join('');
const major = roads(['trunk', 'primary', 'secondary']), minor = roads(['tertiary']), streets = roads(['residential']);
const rivers = water.lines.filter(l => l.kind === 'river').map(l => pathOf(l.pts)).join('');
const streams = water.lines.filter(l => l.cls === 'stream' || l.cls === 'canal').map(l => pathOf(l.pts, 14)).join('');

// The ground grid (src/area/area.ts decodeGrid): heights by row steps, then a class a cell.
const g = JSON.parse(readFileSync(`${AREA}/ground.json`, 'utf8')).grid, raw = gunzipSync(readFileSync(`${AREA}/ground.bin`));
const n = g.nx * g.ny, heights = new Float32Array(n);
for (let j = 0; j < g.ny; j++) { let h = 0; for (let i = 0; i < g.nx; i++) { const k = j * g.nx + i; h += raw.readInt16LE(2 * k); heights[k] = h * g.heightScale; } }
const i0 = Math.max(0, Math.floor((x0 - g.x0) / g.step) - 1), i1 = Math.min(g.nx - 1, Math.ceil((x0 + W * M_PER_UNIT - g.x0) / g.step) + 1);
const j0 = Math.max(0, Math.floor((y1 - H * M_PER_UNIT - g.y0) / g.step) - 1), j1 = Math.min(g.ny - 1, Math.ceil((y1 - g.y0) / g.step) + 1);

// The contours: every 25 m, by marching squares over the heights (smoothed once), their pieces chained into lines.
const STEP_M = 25, smooth = new Float32Array(n);
for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
  let sum = 0, count = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && ii < g.nx && jj >= 0 && jj < g.ny) { sum += heights[jj * g.nx + ii]; count++; } }
  smooth[j * g.nx + i] = sum / count;
}
let low = Infinity, high = -Infinity;
for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const h = smooth[j * g.nx + i]; low = Math.min(low, h); high = Math.max(high, h); }
const contours = [];
for (let level = Math.ceil(low / STEP_M) * STEP_M; level < high; level += STEP_M) {
  const pieces = [];
  /** Where the level crosses the cell edge from grid point a to b (m east, m north). */
  const cross = (ia, ja, ib, jb) => { const a = smooth[ja * g.nx + ia], b = smooth[jb * g.nx + ib], t = (level - a) / (b - a); return [g.x0 + (ia + (ib - ia) * t) * g.step, g.y0 + (ja + (jb - ja) * t) * g.step]; };
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], above = c.map(([a, b]) => smooth[b * g.nx + a] >= level);
    const cuts = [];
    for (let e = 0; e < 4; e++) if (above[e] !== above[(e + 1) % 4]) cuts.push(cross(...c[e], ...c[(e + 1) % 4]));
    for (let k = 0; k + 1 < cuts.length; k += 2) pieces.push([cuts[k], cuts[k + 1]]);
  }
  // Chained: each piece's ends are shared with its neighbours' (the same edge, the same crossing).
  const key = p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`, ends = new Map();
  pieces.forEach((p, k) => { for (const e of p) { const q = key(e); ends.set(q, [...(ends.get(q) ?? []), k]); } });
  const used = new Uint8Array(pieces.length);
  for (let k = 0; k < pieces.length; k++) {
    if (used[k]) continue;
    used[k] = 1;
    const line = [...pieces[k]];
    for (const atTail of [true, false]) {
      for (;;) {
        const end = atTail ? line[line.length - 1] : line[0], nextK = (ends.get(key(end)) ?? []).find(m => !used[m]);
        if (nextK === undefined) break;
        used[nextK] = 1;
        const [a, b] = pieces[nextK], far = key(a) === key(end) ? b : a;
        if (atTail) line.push(far); else line.unshift(far);
      }
    }
    contours.push({ level, d: pathOf(line, 30) });
  }
}
const lines = contours.filter(c => c.d), index = lines.filter(c => c.level % 100 === 0).map(c => c.d).join(''), thin = lines.filter(c => c.level % 100 !== 0).map(c => c.d).join('');

// The built-up ground: the grid's urban cells (class 7), each row's runs as one stroke a cell high.
const classes = raw.subarray(2 * n, 3 * n), cell = g.step / M_PER_UNIT;
let town = '';
for (let j = j0; j <= j1; j++) {
  for (let i = i0; i <= i1; i++) {
    if (classes[j * g.nx + i] !== 7) continue;
    let run = 1;
    while (i + run <= i1 && classes[j * g.nx + i + run] === 7) run++;
    const [u, v] = at(g.x0 + (i - 0.5) * g.step, g.y0 + j * g.step);
    if (v > 0 && v < H) town += `M${u} ${v}h${Math.round(run * cell)}`;
    i += run;
  }
}

// The sea and the large lakes (classes 5, 6, 16; a body of at least BODY_M2, so a river's or a pond's few cells stay
// out: Geisa has none): each row's runs as filled cells, one path.
const WATER = new Set([5, 6, 16]), BODY_M2 = 500_000, big = new Uint8Array(n);
{
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s] || !WATER.has(classes[s])) continue;
    const body = [s];
    seen[s] = 1;
    for (let k = 0; k < body.length; k++) {
      const c = body[k], i = c % g.nx;
      for (const d of [i > 0 ? c - 1 : -1, i < g.nx - 1 ? c + 1 : -1, c - g.nx, c + g.nx]) if (d >= 0 && d < n && !seen[d] && WATER.has(classes[d])) { seen[d] = 1; body.push(d); }
    }
    if (body.length * g.step * g.step >= BODY_M2) for (const c of body) big[c] = 1;
  }
}
let sea = '';
for (let j = j0; j <= j1; j++) {
  for (let i = i0; i <= i1; i++) {
    if (!big[j * g.nx + i]) continue;
    let run = 1;
    while (i + run <= i1 && big[j * g.nx + i + run]) run++;
    const [u, v] = at(g.x0 + (i - 0.5) * g.step, g.y0 + (j + 0.5) * g.step), [u1, v1] = at(g.x0 + (i + run - 0.5) * g.step, g.y0 + (j - 0.5) * g.step);
    if (v1 > -20 && v < H + 20) sea += `M${u} ${v}H${u1}V${v1}H${u}z`;
    i += run;
  }
}

// The position held (the table's, src/balance.json) and each entry of the chapter's missions, with its road to the
// position: the shortest way over the whole network (Dijkstra from the node nearest the entry).
const balance = JSON.parse(readFileSync('src/balance.json', 'utf8')), chapter = chapterFile;
const home = [balance.position.x, balance.position.y], entries = new Map();
for (const f of (existsSync(CHAPTER) ? readdirSync(CHAPTER) : []).filter(f => /^m\d+\.json$/.test(f) && existsSync(`${CHAPTER}/${f}`))) {
  const m = JSON.parse(readFileSync(`${CHAPTER}/${f}`, 'utf8'));
  if (chapter.missions.includes(m.id)) for (const e of Object.values(m.entries ?? {})) entries.set(e.join(), e);
}
const nearest = ([x, y]) => { let best = 0, d = Infinity; net.nodes.forEach(([a, b], k) => { const q = (a - x) ** 2 + (b - y) ** 2; if (q < d) { d = q; best = k; } }); return best; };
const links = net.nodes.map(() => []);
for (const r of net.roads) {
  let length = 0;
  for (let k = 1; k < r.pts.length; k++) length += Math.hypot(r.pts[k][0] - r.pts[k - 1][0], r.pts[k][1] - r.pts[k - 1][1]);
  links[r.from].push({ to: r.to, length, pts: r.pts });
  links[r.to].push({ to: r.from, length, pts: [...r.pts].reverse() });
}
/** The road from node `a` to node `b`: its points, or none. */
function wayOf(a, b) {
  const far = new Float64Array(net.nodes.length).fill(Infinity), by = new Array(net.nodes.length), open = new Set([a]);
  far[a] = 0;
  while (open.size) {
    let at = -1;
    for (const k of open) if (at < 0 || far[k] < far[at]) at = k;
    if (at === b) break;
    open.delete(at);
    for (const l of links[at]) if (far[at] + l.length < far[l.to]) { far[l.to] = far[at] + l.length; by[l.to] = { from: at, pts: l.pts }; open.add(l.to); }
  }
  const pts = [];
  for (let at = b; by[at]; at = by[at].from) pts.unshift(...by[at].pts);
  return pts;
}
// (Until a chapter's missions are written, no roads: its file holds the cut alone.)
const routes = {};
if (entries.size) { const goal = nearest(home); for (const [key, e] of entries) routes[key] = pathOf([e, ...wayOf(nearest(e), goal), home], 0); }
writeFileSync(META, `${JSON.stringify({ cut: { x0: +x0.toFixed(1), y1: +y1.toFixed(1), mPerUnit: +M_PER_UNIT.toFixed(4), w: W, h: H }, home: entries.size || isGeisa ? home : null, routes }, null, 1)}\n`);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" fill="none" stroke-linecap="round" stroke-linejoin="round">`
  + (sea ? `<path class="sea" d="${sea}"/>` : '') + `<path class="contour" d="${thin}"/><path class="contour index" d="${index}"/><path class="town" stroke-width="${cell.toFixed(1)}" stroke-linecap="butt" d="${town}"/>`
  + `<path class="water stream" d="${streams}"/><path class="water river" d="${rivers}"/><path class="road street" d="${streets}"/><path class="road minor" d="${minor}"/><path class="road major" d="${major}"/></svg>\n`;
writeFileSync(OUT, svg);
console.log(`bakeMap: ${META}, ${Object.keys(routes).length} roads to the position; ${OUT}, ${(svg.length / 1024).toFixed(0)} KB; heights ${low.toFixed(0)} to ${high.toFixed(0)} m, ${lines.length} contour lines`);
