/**
 * The chapter's open case (a video game's mission chooser; the owner's case, 2026-12-11): the chapter's real ground as
 * a painted relief model laid in the Zarges's open lid, the mission slide over it on the projector, and the base's grey
 * foam: a cut-out per unit type near the hinge (its model lying in it once owned, empty while not, olive cloth tape
 * across a locked one), a DYMO label over each (its name and price: a press on it buys), the money's and the chapter's
 * stars' DYMO strips at the row's left end.
 *
 * - **The missions** are areas on the slide (missionSlide.ts), each grown out from where it is fought over, its
 *   border on the ground's own lines; its number, name and stars written inside. Each mission also keeps its roads to
 *   the position and the battle's opening camera (the dive's end).
 * - **A won star** is filled in live on the slide, once the camera is back over the case (`starsFrom`).
 * - **Buying** drops the model into its cut-out with a small bounce.
 *
 * Everything shown comes from the chapter's model (src/game/outerModel.ts) and its missions' files; `show` draws a new
 * model over the same things. Pure picture: the screen (tableScreen.ts) owns the camera, the presses and the time.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { ChapterModel, MissionTile, OfferTile } from '../../game/outerModel';
import { deskModel } from './deskModel';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { roadGraphInPieces } from '../../rules/roadGraph';
import { routesOf } from '../../rules/state';
import { openingCamera } from '../../game/opening';
import type { CameraState } from '../../contract/snapshot';
import type { Road } from '../../area/area';
import { paint, type Painted } from './tableArt';
import { EXAGGERATION, featuresOf, makeRelief, waitNextFrame, type Line, type Relief } from './relief';
import { balancesOf, GRAPHS, placesOf, ROUTES } from './chapterPlaces';
import { STAND_MODEL_OF } from '../../render/units/modelIds';
import { drawMoneyLabel, drawStarsLabel, drawUnitLabel } from './dymo';
import { DRAWN_BORDERS } from './missionBorders';
import { paintMissionSlide, type GroundLine, type MissionSlide } from './missionSlide';
import { slideFaceIn } from '../board/boardArt';
import specialElite from '../fonts/special-elite.woff?url';
import leroyLettering from '../fonts/leroy-lettering.woff?url';
import { ZARGES, zargesLayout, type Pocket, type ZargesLayout } from './zargesLayout';
import { seeded, slideBytes } from './slideArt';
import type { Frame, Projector } from './projector';

/** The table top's height; the relief's width as built and its middle's place on the table (z, toward the viewer). All
 * m. (The relief is scaled down to fit the case's lid where it is deeper than the lid holds.) */
export const TABLE = { top: 0.9, relief: 2.7, reliefZ: -0.42 } as const;

/** A mission on the map: its tile, its area's index on the slide, the point its hit area stands on (its writing), its
 * roads to the position (the relief's frame) and its opening camera. */
interface Site { tile: MissionTile; k: number; hit: THREE.Object3D; roads: THREE.CatmullRomCurve3[]; camera: CameraState | null }

/** A unit type in the foam: its tile, its cut-out, its label (painting and hit), its model (null: none), when it was
 * bought (its drop; -1 none), whether it is drawn taped shut (locked). */
interface Tray { tile: OfferTile; k: number; pocket: Pocket; label: Painted; hit: THREE.Object3D; model: THREE.Group | null; boughtAt: number; tape: THREE.Mesh }

/** The open case's chapter, built. */
export interface TableScene {
  relief: Relief;
  /** The relief's frame (in the lid): `world` reads through it. */
  table: THREE.Group;
  /** What lies in the lid (the map) and in the base (the foam tray), in the room's frame as the case stands open. */
  lidPart: THREE.Group; basePart: THREE.Group;
  layout: ZargesLayout;
  sites: Map<string, Site>; shelf: Map<string, Tray>;
  /** The mission slide and its bytes for the projector (null: not painted yet, painted by `paintSlide`). */
  slide: SlideOn | null;
  /** The mission slide painted for the projector's chooser frame `f` (once). */
  paintSlide(projector: Projector, f: Frame): Promise<SlideOn>;
  /** Draws model `m` at time `t`, s. */
  show(m: ChapterModel, t: number): void;
  /** The stars won since the slide last showed them are filled in live from time `t`, s (the camera back over the case). */
  starsFrom(t: number): void;
  /** Draws the stands `ids` taped shut (the pictures' and the checks': the rules lock no unit yet). */
  lock(ids: readonly string[]): void;
  /** Moves what moves at time `t`, s (a bought model's drop, a star's fill), on `projector`. */
  update(t: number, projector: Projector): void;
  /** The relief's heights `exaggeration` times the real (EXAGGERATION as built; 1 at the dive's end). */
  flatten(exaggeration: number): void;
  /** The world place of a point of the relief's frame. */
  world(v: THREE.Vector3): THREE.Vector3;
}

/** A mission slide with its bytes for the projector (its painted layers not kept: only the bytes are read). */
type SlideOn = Omit<MissionSlide, 'paint'> & { bytes: Uint8Array };

/** The mission slide last painted, with what it was painted from (`key`): the table is built again behind the result
 * on each trip back, and its slide comes out the same while no mission has opened (the stars won are the projector's,
 * not the slide's). Painted and read back, it held a frame 200-220 ms on each trip back (the 3070, smoke:owner,
 * 2026-12-12). One kept, its bytes (16 MB). */
let slideKept: { key: string; slide: SlideOn } | null = null;

/** The longest the table's build works before it lets the page draw a frame, ms. */
const BUILD_SLICE_MS = 4;
/** A bought model's drop into its cut-out: from how high, m, and how long, s. */
const DROP = { m: 0.32, s: 0.5 } as const;
/** A star's fill: how long, s, after the camera is back, and between two stars. */
const STAR_FILL = { s: 0.6, wait: 0.4, between: 0.35 } as const;

/** The stars each mission's slide last showed (a page's: the slide is painted again after every battle, and a star won
 * since is filled in live). */
const STARS_SHOWN = new Map<string, boolean[]>();

/** Star `k` of mission `id` taken as not yet shown on the slide (the pictures': the next table built fills it in live,
 * as after a battle that won it). */
export function forgetStar(id: string, k: number): void {
  const seen = STARS_SHOWN.get(id);
  if (seen) seen[k] = false;
}

/** The grey foam's pores painted, once a page (the same every time: its seed is fixed). The table is built again
 * behind each battle's result, and its 14,000 pores painted there held a task about 50 ms on the RTX 3070 laptop as
 * the result rose (2026-12-14). Only read: each table's texture is made from it. */
let foamCanvas: HTMLCanvasElement | null = null;

/** The grey foam's picture: fine open pores and a few deeper ones, tiling. */
function foamPicture(): THREE.CanvasTexture {
  foamCanvas ??= paint(512, 512, p => {
    const g = p.g, rnd = seeded(9);
    p.fill('#8a8b88');
    for (let k = 0; k < 14000; k++) { g.fillStyle = rnd() < 0.62 ? `rgba(0,0,0,${0.1 + rnd() * 0.28})` : `rgba(255,255,255,${0.04 + rnd() * 0.07})`; g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 0.6 + rnd() * 1.5, 0, Math.PI * 2); g.fill(); }
  }).texture.image as HTMLCanvasElement;
  // (Its texture as paint() makes one: the same colour space and anisotropy.)
  const t = new THREE.CanvasTexture(foamCanvas);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** The foam tray in the base: its top with the cut-outs (an alpha map), each cut-out's floor and walls, the labels, the
 * tapes and the strips. */
function buildTray(L: ZargesLayout, topY: number, offers: readonly OfferTile[], foam: THREE.Texture): { group: THREE.Group; labels: Painted[]; hits: THREE.Object3D[]; tapes: THREE.Mesh[]; money: Painted; stars: Painted } {
  const group = new THREE.Group(), W = L.innerW, D = L.innerD, foamY = topY + L.foamY, depth = 0.075;
  const top = foam.clone(); top.repeat.set(W * 3, D * 3); top.needsUpdate = true;
  const inside = foam.clone(); inside.repeat.set(2, 2); inside.needsUpdate = true;
  const foamM = new THREE.MeshStandardNodeMaterial({ map: top, color: 0x4a4b4a, roughness: 1 }), pocketM = new THREE.MeshStandardNodeMaterial({ map: inside, color: 0x27282a, roughness: 1 });
  // (The cut-outs: holes in the foam's top, a rounded rectangle each.)
  const holes = document.createElement('canvas');
  holes.width = 1024; holes.height = Math.round((1024 * D) / W);
  const hg = holes.getContext('2d')!, toPx = (x: number, z: number) => [((x + W / 2) / W) * holes.width, ((z - (L.baseZ - D / 2)) / D) * holes.height] as const;
  hg.fillStyle = '#fff'; hg.fillRect(0, 0, holes.width, holes.height); hg.fillStyle = '#000';
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.receiveShadow = true; group.add(o); return o; };
  for (const q of L.pockets) {
    const [px, pz] = toPx(q.x - q.w / 2, q.z - q.d / 2);
    hg.beginPath(); hg.roundRect(px, pz, (q.w / W) * holes.width, (q.d / D) * holes.height, 9); hg.fill();
    box(q.w, 0.004, q.d, pocketM, q.x, foamY - depth, q.z);
    box(q.w, depth, 0.004, pocketM, q.x, foamY - depth / 2, q.z - q.d / 2); box(q.w, depth, 0.004, pocketM, q.x, foamY - depth / 2, q.z + q.d / 2);
    box(0.004, depth, q.d, pocketM, q.x - q.w / 2, foamY - depth / 2, q.z); box(0.004, depth, q.d, pocketM, q.x + q.w / 2, foamY - depth / 2, q.z);
  }
  const holesTex = new THREE.CanvasTexture(holes); holesTex.colorSpace = THREE.NoColorSpace;
  Object.assign(foamM, { alphaMap: holesTex, alphaTest: 0.5 });
  const foamTop = new THREE.Mesh(new THREE.PlaneGeometry(W, D), foamM);
  foamTop.rotation.x = -Math.PI / 2; foamTop.position.set(0, foamY, L.baseZ); foamTop.receiveShadow = true;
  group.add(foamTop);
  // (Under the cut-outs' floors: the foam's body, down to the base's floor. Up to the top it hid the models.)
  const bodyH = L.foamY - depth - 0.02;
  box(W, bodyH, D, pocketM, 0, topY + 0.015 + bodyH / 2, L.baseZ);
  const labelOf = (pw: number, ph: number, w: number, h: number, x: number, z: number, turn: number) => {
    const art = paint(pw, ph, () => undefined), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardNodeMaterial({ map: art.texture, transparent: true, roughness: 0.35, metalness: 0 }));
    m.rotation.set(-Math.PI / 2, 0, turn); m.position.set(x, foamY + 0.0015, z); m.receiveShadow = true;
    group.add(m);
    return { art, m };
  };
  const labels: Painted[] = [], hits: THREE.Object3D[] = [], tapes: THREE.Mesh[] = [], rnd = seeded(5);
  const tapeM = new THREE.MeshStandardNodeMaterial({ map: top, color: 0x6a7046, roughness: 0.95 });
  offers.forEach((_, k) => {
    const q = L.pockets[k]!, l = labelOf(640, 96, q.label.w, q.label.h, q.label.x, q.label.z, (rnd() - 0.5) * 0.025);
    labels.push(l.art);
    const hit = new THREE.Object3D(); hit.position.copy(l.m.position); group.add(hit); hits.push(hit);
    // (Olive cloth tape across the cut-out and its label, no words on it: shown only on a locked unit.)
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.002, q.d + q.label.h + 0.04), tapeM);
    tape.position.set(q.x, foamY + 0.004, q.z - q.label.h / 2 - 0.01); tape.rotation.y = (k % 2 ? 1 : -1) * 0.13; tape.castShadow = tape.receiveShadow = true; tape.visible = false;
    group.add(tape); tapes.push(tape);
  });
  const money = labelOf(560, 96, L.money.w, L.money.h, L.money.x, L.money.z, 0.012).art;
  const stars = labelOf(560, 96, L.stars.w, L.stars.h, L.stars.x, L.stars.z, -0.01).art;
  return { group, labels, hits, tapes, money, stars };
}

/** The ground's lines for the slide's areas, from the area's roads (`roads`) and its border's and water's files. */
async function groundLines(area: string, roads: readonly Line[]): Promise<GroundLine[]> {
  const f = await featuresOf(area), lines: GroundLine[] = [];
  for (const b of f.border) lines.push({ kind: 'border', pts: b });
  for (const w of f.water) if (w.kind === 'river' || w.cls === 'canal' || w.cls === 'river') lines.push({ kind: 'river', pts: w.pts }); else if (w.cls === 'stream') lines.push({ kind: 'stream', pts: w.pts });
  for (const r of roads) if (r.cls === 'primary' || r.cls === 'trunk' || r.cls === 'secondary') lines.push({ kind: 'main', pts: r.pts }); else if (r.cls === 'tertiary') lines.push({ kind: 'minor', pts: r.pts });
  return lines;
}

/** The open case's chapter `c` (its missions in `missions`, laid over the table `balance`), drawn first with model `m`. */
export async function buildTable(c: Chapter, missions: Readonly<Record<string, Mission>>, balance: Balance, m: ChapterModel): Promise<TableScene> {
  const balances = balancesOf(c, missions, balance), places = placesOf(balances);
  const offers = m.offers, L = zargesLayout(offers.length, TABLE.reliefZ);
  // (The map cut to the lid's own shape, a little inside it.)
  const relief = await makeRelief(c.area, places, TABLE.relief, 0x3a3b36, undefined, (L.innerW - 0.06) / (L.innerD - 0.06));
  // The map in the lid: the relief scaled to fit inside it, its highest ground just under the lid's rim.
  const fit = Math.min(1, (L.innerW - 0.06) / relief.w, (L.innerD - 0.06) / relief.d);
  const table = new THREE.Group(), lidPart = new THREE.Group(), basePart = new THREE.Group();
  table.scale.setScalar(fit);
  table.position.set(0, TABLE.top + L.hingeY - 0.018 - relief.top * fit, L.lidZ);
  table.add(relief.mesh);
  lidPart.add(table);
  // (Under the map, down to the lid's floor: a block of the dark foam it is set in.)
  const lidFloor = TABLE.top + L.hingeY - ZARGES.lidH * 0.94, mapFoot = table.position.y;
  if (mapFoot > lidFloor + 0.005) {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(relief.w * fit + 0.02, mapFoot - lidFloor, relief.d * fit + 0.02), new THREE.MeshStandardNodeMaterial({ color: 0x1f2021, roughness: 1 }));
    bed.position.set(0, (lidFloor + mapFoot) / 2 - 0.001, L.lidZ); bed.receiveShadow = true;
    lidPart.add(bed);
  }
  // (The area's road graph and each mission's routes made once a page and kept, in pieces between frames.)
  let graph = GRAPHS.get(c.area);
  if (!graph) {
    const pieces = roadGraphInPieces(relief.roads as unknown as Road[]);
    let since = performance.now();
    for (let r = pieces.next(); ; r = pieces.next()) {
      if (r.done) { graph = r.value; break; }
      if (performance.now() - since > BUILD_SLICE_MS) { await waitNextFrame(); since = performance.now(); }
    }
    GRAPHS.set(c.area, graph);
  }
  // The missions: each one's place, roads and opening camera.
  const sites = new Map<string, Site>();
  for (const [k, t] of m.missions.entries()) {
    const q = balances.get(t.id), routes = q ? ROUTES.get(t.id) ?? ROUTES.set(t.id, routesOf(graph, q)).get(t.id)! : [];
    const roads = routes.map(r => new THREE.CatmullRomCurve3(r.pts.filter((_, j) => j % 2 === 0 || j === r.pts.length - 1).map(([x, y]) => relief.at(x, y, 0.006)), false, 'centripetal'));
    const hit = new THREE.Object3D(); table.add(hit);
    sites.set(t.id, { tile: t, k, hit, roads, camera: q && routes.length ? openingCamera(q, routes, missions[t.id]?.look?.camera) : null });
    await waitNextFrame();
  }
  // The foam tray: the cut-outs, the labels, the models of the units owned.
  const tray = buildTray(L, TABLE.top, offers, foamPicture());
  basePart.add(tray.group);
  const shelf = new Map<string, Tray>();
  for (const [k, o] of offers.entries()) {
    await waitNextFrame();
    const q = L.pockets[k]!, id = STAND_MODEL_OF[o.id], model = id ? await deskModel(id, 1).catch(() => null) : null;
    if (model) {
      // (About three quarters of its cut-out's length, nose to tail, kept inside the cut-out's width.)
      const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      model.scale.setScalar(Math.min((q.d * 0.75) / Math.max(size.z, 1e-3), (q.w * 0.92) / Math.max(size.x, 1e-3)));
      // (Lying in its cut-out, nose up the table; shown once owned.)
      model.position.set(q.x, TABLE.top + L.foamY - 0.05, q.z); model.rotation.y = Math.PI;
      model.traverse(o3 => { if ((o3 as THREE.Mesh).isMesh) o3.castShadow = o3.receiveShadow = true; });
      model.visible = o.isHad;
      basePart.add(model);
    }
    shelf.set(o.id, { tile: o, k, pocket: q, label: tray.labels[k]!, hit: tray.hits[k]!, model, boughtAt: -1, tape: tray.tapes[k]! });
  }
  const locked = new Set<string>();
  let lastModel = m, fillFrom = Infinity, slide: SlideOn | null = null;
  /** Each star's fill as it is to be shown (0 to 1), by area and slot, and when each starts to fill (live). */
  const starAt = new Map<string, number>();
  /** What each painting last showed (painted again only when that changes). */
  const shown = new Map<string, string>();
  const once = (name: string, what: unknown, draw: () => void) => { const key = JSON.stringify(what); if (shown.get(name) !== key) { shown.set(name, key); draw(); } };
  const self: TableScene = {
    relief, table, lidPart, basePart, layout: L, sites, shelf,
    get slide() { return slide; },
    async paintSlide(projector, turned) {
      if (slide) return slide;
      // (Painted in the map's own frame, unturned: the slide turns with the map (the ops room's table, room.ts
      // OPS_MAP_TURN), its frame's turn read only where the light lands.)
      const f: Frame = { ...turned, turn: 0 };
      const lines = await groundLines(c.area, relief.roads);
      // (The map's frame at rest, the case open: the lid's and the case's own moves left out.)
      table.updateMatrix();
      const v = new THREE.Vector3(), lift = relief.top * 0.35, cut = relief.cut, mw = cut.x1 - cut.x0, mh = cut.y1 - cut.y0;
      // (A ground point to the slide: on the relief's frame at a mean height, then to the room, then thrown up the light.)
      const uvAt = (x: number, y: number): [number, number] => {
        v.set(((x - cut.x0) / mw) * relief.w - relief.w / 2, lift, ((cut.y1 - y) / mh) * relief.d - relief.d / 2);
        v.applyMatrix4(table.matrix);
        return projector.uvOf(v.x, v.y, v.z, f);
      };
      const [u0, v0] = uvAt(cut.x0, cut.y1), [u1, v1] = uvAt(cut.x1, cut.y0);
      // (Where the owner drew the chapter's borders, each mission's area is the one round his number, the lines his:
      // the missions' own places do not lie in his areas.)
      const drawn = DRAWN_BORDERS[c.id];
      const sitesUv = m.missions.map(t => {
        const q = balances.get(t.id), inside = drawn?.inside[t.id], p = inside ? { x: inside[0], y: inside[1] } : q?.position ?? { x: (cut.x0 + cut.x1) / 2, y: (cut.y0 + cut.y1) / 2 };
        return uvAt(p.x, p.y);
      });
      const input = { missions: lastModel.missions, sites: sitesUv, map: { u0, v0, u1, v1 }, lines: lines.map(l => ({ kind: l.kind, uv: l.pts.map(([x, y]) => uvAt(x, y)) })), ...(drawn ? { drawn: drawn.lines.map(l => l.map(([x, y]) => uvAt(x, y))) } : {}) };
      // (What the slide's paint reads: each mission's place in the order, number, name, whether it is open and how many
      // stars it has (missionSlide.ts), the sites, the map and the lines.)
      const key = JSON.stringify([input.missions.map(t => [t.id, t.n, t.name, t.isOpen, t.stars.length]), input.sites, input.map, input.lines, input.drawn ?? null]);
      if (slideKept?.key === key) slide = slideKept.slide;
      else {
        // (Its writing lettered in the wall sheets' face: in before it is painted, else a fallback face is kept.)
        await slideFaceIn({ typed: specialElite, lettered: leroyLettering });
        await waitNextFrame();
        // (Its paint measured for the shot tools: tools/missionBordersShots.mjs.)
        const paintFrom = performance.now(), { paint, ...painted } = paintMissionSlide(input);
        performance.measure('mission-slide-paint', { start: paintFrom });
        await waitNextFrame();
        slide = { ...painted, bytes: slideBytes(paint, false) };
        slideKept = { key, slide };
      }
      // (Each mission's hit area on its writing: the slide point back down to the map.)
      for (const [, s] of sites) {
        const [lu, lv] = slide.labels[s.k] ?? [0.5, 0.5], ly = TABLE.top + L.hingeY - 0.03, k = (projector.lens.y - TABLE.top) / (projector.lens.y - ly);
        const sx = f.x + (lu - 0.5) * 2 * f.hx, sz = f.z + (lv - 0.5) * 2 * f.hz, lz = f.lz ?? f.z;
        v.set(f.x + (sx - f.x) / k, ly, lz + (sz - lz) / k);
        s.hit.position.copy(v.applyMatrix4(table.matrix.clone().invert()));
      }
      return slide;
    },
    show(next, t) {
      lastModel = next;
      for (const tile of next.missions) {
        const s = sites.get(tile.id);
        if (!s) continue;
        s.tile = tile;
        const seen = STARS_SHOWN.get(tile.id);
        tile.stars.forEach((won, q) => {
          const key = `${s.k}:${q}`;
          // (A star the slide showed already is filled at once; one won since waits for the camera, then fills.)
          const was = starAt.get(key), isPending = was !== undefined && was !== Infinity && was !== -Infinity;
          if (!won) starAt.set(key, Infinity);
          else if (isPending) return;
          else if (!seen || seen[q] || was === -Infinity) starAt.set(key, -Infinity);
          else starAt.set(key, NaN);
        });
        STARS_SHOWN.set(tile.id, [...tile.stars]);
      }
      once('money', next.currency, () => tray.money.redraw(p => drawMoneyLabel(p, next.currency)));
      once('stars', [next.stars, next.slots], () => tray.stars.redraw(p => drawStarsLabel(p, next.stars, next.slots)));
      for (const o of next.offers) {
        const s = shelf.get(o.id);
        if (!s) continue;
        if (o.isHad && !s.tile.isHad) s.boughtAt = t;
        s.tile = o;
        const name = o.id.replace(/-/g, ' ').toUpperCase(), isLocked = locked.has(o.id) && !o.isHad;
        once(`label ${o.id}`, [o, isLocked], () => s.label.redraw(p => drawUnitLabel(p, name, o.price, o.isHad, o.canBuy, s.k + 11)));
        s.tape.visible = isLocked;
        if (s.model) s.model.visible = o.isHad;
      }
    },
    starsFrom(t) { fillFrom = t; },
    lock(ids) { locked.clear(); for (const id of ids) locked.add(id); self.show(lastModel, 0); },
    update(t, projector) {
      // (The stars won since the slide last showed them, filled one after another once the camera is back.)
      let n = 0;
      for (const [key, from] of starAt) {
        const [k, q] = key.split(':').map(Number) as [number, number];
        if (Number.isNaN(from)) {
          if (Number.isFinite(fillFrom)) starAt.set(key, fillFrom + STAR_FILL.wait + n++ * STAR_FILL.between);
          projector.star(k, q, 0);
          continue;
        }
        projector.star(k, q, from === -Infinity ? 1 : from === Infinity ? 0 : Math.min(1, Math.max(0, (t - from) / STAR_FILL.s)));
      }
      // (A unit just bought drops into its cut-out: a fall, a small bounce.)
      for (const [, s] of shelf) {
        if (!s.model) continue;
        const since = t - s.boughtAt, rest = TABLE.top + L.foamY - 0.05;
        if (s.boughtAt < 0 || since > DROP.s) { s.model.position.y = rest; continue; }
        const u = since / DROP.s, fall = 0.62;
        s.model.position.y = rest + (u < fall ? DROP.m * (1 - (u / fall) ** 2) : 0.018 * Math.sin(((u - fall) / (1 - fall)) * Math.PI));
      }
    },
    flatten(exaggeration) { relief.mesh.scale.y = exaggeration / EXAGGERATION; },
    world: v => table.localToWorld(v.clone()),
  };
  self.show(m, 0);
  return self;
}
