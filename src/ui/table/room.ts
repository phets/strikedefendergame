/**
 * The map room (a video game's chapter screen; the owner's wish of 2026-11-27, the lead's notes on the mock-up): one
 * sand table a chapter, side by side along the bunker's back wall in the order of play, each under its own lamp hung on
 * a cord, a stencilled board on the wall above it.
 *
 * - **Open:** painted, its lamp lit, a faint haze in the lamp's cone.
 * - **Locked:** its relief under a dust sheet, its lamp off, a brass padlock on the table's edge, and on its board a red
 *   padlock with the stars got of those needed, lit.
 * - **To come** (no area yet): a dust sheet over a lump, a padlock, only its number on the board.
 * - **Unlocking** (`unlock`), the moment: the padlock springs and drops, the lamp catches (a tungsten red first, a
 *   stutter), the sheet is pulled off, the paint sweeps across the plaster, the board's padlock goes.
 *
 * The chapter in play is the full table (tableScene.ts), set on its seat's frame (`place`); the others are far tables,
 * relief and paint only (relief.ts `reliefOf`), built after the room's first frame (`buildFar`). Round them the bunker:
 * a ceiling with beams, cable trays, a status board and a clock, a radio desk, filing cabinets, the situation map on
 * the end wall, a red lamp by the door (roomKit.ts). Pure picture: the screen (tableScreen.ts) owns the camera, the
 * presses and the time.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { color, float, mix, mx_noise_float, normalMap, normalView, positionViewDirection, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { Balance } from '../../rules/battle';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { SWEEP } from './buildSweep';
import { bakedLook, bakedUv, makeRelief, nextFrame, type Relief } from './relief';
import { bunkerDoor, cableTray, cageLamp, chair, crates, droppedCable, extinguisher, filingCabinet, padlock, radioDesk, situationMap, statusBoard, wallClock, type StatusLine } from './roomKit';
import { box, face, FACE, INK, paint, type Painted, type Pen } from './tableArt';
import { chapterPlaces, TABLE } from './tableScene';
import { steadyShadowPass } from '../../render/look/steadyShadowPass';

/** The tables' spacing along the room, m; the back wall's z, the ceiling's height, m. */
export const SPACING = 4.6;
const WALL_Z = -3.3, CEILING = 4.8;
/** The lamps: where the shade hangs (y), their colour (the look's sun: the battle's light), power, cone (its half angle,
 * rad), penumbra and decay, every table's the same (the shadow lamp moved over the table in focus is one of them, so
 * focusing a table changes nothing on it but its shadows, faded in); the fill's. */
const LAMP = { y: 2.85, color: 0xfff1dc, power: 36, angle: 0.8, penumbra: 0.55, decay: 1.6 } as const, FILL = { sky: 0xc8ccc4, ground: 0x2e261c, power: 0.32 } as const;
/** How long the shadows fade out on the table left and in on the table focused, s each. */
const SHADOW_HAND_S = 0.45;
/** The boards' height on the wall (their middle), m: over the lamps' shades as the room's view sees them. */
const BOARD_Y = 3.9;
/** The boards' width, m, and how far along the row each hangs from its seat's middle: the room's view (tableScreen.ts
 * roomShot) sees each lamp's cord on the wall behind, the first one's about 4.1 m along, which ran through LÜBECK's C;
 * moved along and narrowed, every board's name reads whole between the cords, at 16:9 and 4:3. */
const BOARD = { w: 2.7, shift: 1.1 } as const;
/** A lit bulb's colour, an unlit one's. */
const BULB_ON = new THREE.Color(4, 3.6, 3), BULB_OFF = new THREE.Color(0.05, 0.045, 0.04);
/** The plaster under a locked table's sheet (sRGB), and the dust sheet's cloth. */
const PLASTER = 0xc6c0b2, CLOTH = 0x6c6553;
/** A locked table's paint's tone (the bake is brighter than the room's paint: buildSweep.ts SWEEP.paint, the open
 * tables'). */
const FAR = { paint: SWEEP.paint } as const;
/** How high at least the model's shape shows under a dust sheet, m (its relief's highest point raised to it). */
const SHEET_RISE = 0.11;
/** The unlock's beat, s from its start: the padlock springs and drops, the lamp catches, the sheet comes off, the paint
 * sweeps, the board clears. */
export const UNLOCK = { lock: [0.15, 0.8], lamp: [0.35, 1.45], sheet: [0.9, 1.9], paint: [1.5, 3.1], board: 3.2, end: 3.6 } as const;

/** A chapter's place in the room: its chapter (none: to come), its number, its name, its state, and toward a locked
 * one the stars got of those needed. */
export interface Seat { chapter?: Chapter; n: number; name: string; state: 'open' | 'locked' | 'coming'; stars?: number; need?: number }

/** A seat as built: its seat, its x, its lamp, its board, its far relief, its sheet and padlock, and the unlock's start. */
interface Built {
  seat: Seat; x: number;
  spot: THREE.SpotLight; bulb: THREE.MeshBasicMaterial; haze: { value: number }; cone: THREE.Mesh; lampRig: THREE.Group;
  board: Painted; glow: Painted; frame: THREE.Group; far: THREE.Group; relief: Relief | null; edge: { value: number } | null;
  sheet: THREE.Mesh | null; lock: THREE.Group | null; hit: THREE.Object3D; unlockAt: number;
}

/** The map room, built: its scene, and what the screen moves and reads. */
export interface Room {
  scene: THREE.Scene;
  /** The lamps' haze, its own layer: drawn after the room's occlusion and added over it (in front of what it lights,
   * as haze is; its cones in the occlusion's normals darkened or paled the wall behind them). */
  haze: THREE.Scene;
  /** Seat `k`'s middle along the room (x), m. */
  x(k: number): number;
  /** Over each seat's table, for its hit area in the room's view. */
  hits: readonly THREE.Object3D[];
  /** Builds the locked and coming seats' tables not built yet, or seat `k`'s alone (a relief's making is a long task:
   * a chapter's is made from its whole area, so each is made only once its chapter is turned to, the start and the
   * first chapter paying for none of the others', 2026-12-01). */
  buildFar(k?: number): Promise<void>;
  /** Every seat with nothing on it yet given a sheet over a lump (a chapter's own relief comes with buildFar). */
  lumps(): Promise<void>;
  /** Sets chapter table `g` (tableScene.ts) on seat `k`, as it stands in focus: every open chapter's table is there at
   * once, so focusing one only moves the camera. A locked seat's is hidden under its sheet's relief until `reveal`. */
  place(k: number, g: THREE.Group): void;
  /** Seat `k`'s table shown in place of its locked relief (the unlock's end: the same relief, in the same place). */
  reveal(k: number): void;
  /** Seat `k`'s table in focus from time `t`, s: the shadow lamp handed over to it, the shadows faded out on the table
   * left and in on this one (its light otherwise the same). */
  focus(k: number, t: number): void;
  /** Plays seat `k`'s unlocking from time `t`, s. */
  unlock(k: number, t: number): void;
  /** Writes the status board again. */
  status(lines: readonly StatusLine[]): void;
  /** Moves what moves at time `t`, s (the lamps' sway, the clock, an unlock). */
  update(t: number): void;
}

/** A board's painting: the chapter's number and name; locked, the red padlock (to come: only the number and it). */
function drawBoard(p: Pen, s: Seat): void {
  p.ground('#4c5136', 0.1, s.n + 2);
  p.g.strokeStyle = '#2a2c22'; p.g.lineWidth = 14; p.g.strokeRect(7, 7, p.w - 14, p.h - 14);
  const open = s.state === 'open', ink = open ? INK.light : 'rgba(235,230,208,.55)';
  p.text(`${s.n}`, 74, p.h / 2 + 6, 150, ink, FACE.num, 'center');
  if (s.state !== 'coming') p.text(s.name, 156, p.h / 2 + 4, 120, ink, FACE.name, 'left', { most: open ? p.w - 196 : p.w - 640 });
  if (!open) p.glyph('lock', p.w - (s.state === 'coming' ? 110 : 470), p.h / 2, 120, INK.red);
}
/** A locked board's lit figures: a star and the stars got of those needed, in the lamps' gold. */
function drawNeed(p: Pen, s: Seat): void {
  p.g.clearRect(0, 0, p.w, p.h);
  if (s.state !== 'locked' || !s.need) return;
  p.star(p.w - 360, p.h / 2, 48, true, '#ffcf6a');
  p.text(`${s.stars ?? 0}/${s.need}`, p.w - 44, p.h / 2 + 6, 128, '#ffcf6a', FACE.num, 'right', { glow: 18 });
}

/** A table's frame: the wooden top and legs (the full table's model and a far table stand on it). */
function tableFrame(grain: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), top = box(TABLE.w, 0.08, TABLE.d, 0xffffff, { map: grain, rough: 0.65, r: 0.012 });
  top.position.set(0, TABLE.top - 0.04, 0.02);
  g.add(top);
  for (const [x, z] of [[-1.7, -0.95], [1.7, -0.95], [-1.7, 1.0], [1.7, 1.0]] as const) { const leg = box(0.09, TABLE.top - 0.08, 0.09, 0x3c2a18); leg.position.set(x, (TABLE.top - 0.08) / 2, z); g.add(leg); }
  return g;
}

/** A dust sheet draped over `relief` (its frame's, the relief's middle at the origin, its foot at y = 0), or over a lump
 * where there is none (a chapter to come); its edges falling to the table, a few folds. */
function dustSheet(relief: Relief | null, seed: number): THREE.Mesh {
  const w = (relief?.w ?? TABLE.relief) + 0.3, d = (relief?.d ?? 1.05) + 0.3, nx = 72, nz = 40, geo = new THREE.PlaneGeometry(w, d, nx, nz);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute, cut = relief?.cut;
  /** The model's height under (x, z) of the sheet's frame (0 off the model). */
  const under = (x: number, z: number) => {
    if (!relief || !cut || Math.abs(x) > relief.w / 2 || Math.abs(z) > relief.d / 2) return 0;
    const ax = cut.x0 + ((x + relief.w / 2) / relief.w) * (cut.x1 - cut.x0), ay = cut.y1 - ((z + relief.d / 2) / relief.d) * (cut.y1 - cut.y0);
    return relief.at(ax, ay).y;
  };
  const lumps = Array.from({ length: 7 }, (_, k) => [Math.sin(seed * 7.1 + k * 2.3) * w * 0.36, Math.cos(seed * 3.7 + k * 1.9) * d * 0.3, 0.08 + (0.09 * ((k * 37 + seed * 11) % 5)) / 5, 0.18 + 0.12 * (k % 3)] as const);
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k);
    // Over the model: its highest point near (the cloth spans the valleys), a little above; off it, falling to the wood.
    let y = 0;
    if (relief) for (const [dx, dz] of [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]] as const) y = Math.max(y, under(x + dx, z + dz));
    // (Raised to read: a low coast's model, Lübeck Bay's, would leave the sheet flat; its land shows under the cloth.)
    if (relief) y *= Math.max(1, SHEET_RISE / Math.max(1e-3, relief.top));
    else for (const [lx, lz, h, r] of lumps) y += h * Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / (r * r));
    const inside = Math.min(1, Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)) / 0.2), drape = inside * inside * (3 - 2 * inside);
    // The cloth's own body: a slow billow, long ridges running back from the front, a few creases across; always above
    // the model (never through it).
    const billow = 0.06 * (0.5 + 0.5 * Math.sin(x * 2.3 + seed) * Math.sin(z * 3.1 + seed * 2));
    const fold = 0.035 * Math.abs(Math.sin(x * 11 + Math.sin(z * 5 + seed) * 2.5)) * (0.6 + 0.4 * Math.sin(z * 4 + x)) + 0.006 * Math.abs(Math.sin(z * 23 + x * 7));
    pos.setY(k, (y + 0.025 + billow + fold) * drape - 0.035 * (1 - drape));
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: CLOTH, roughness: 1 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A lamp hung on its cord from the ceiling: the shade, the bulb, its spot (no shadow: the room's one shadow lamp is
 * moved over the full table), and the haze in its cone (`haze` its strength, 0 off; the cone for the room's haze
 * layer, `Room.haze`, not the rig: the occlusion must not see it). */
function hungLamp(on: boolean): { rig: THREE.Group; spot: THREE.SpotLight; bulb: THREE.MeshBasicMaterial; haze: { value: number }; cone: THREE.Mesh } {
  const rig = new THREE.Group(), shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x1c2a1e, roughness: 0.6, side: THREE.DoubleSide }));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0x1c2a1e, roughness: 0.5, metalness: 0.3 }));
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, CEILING - LAMP.y, 6), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 }));
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16), new THREE.MeshStandardMaterial({ color: 0x2a2c28, roughness: 0.6 }));
  const bulb = new THREE.MeshBasicMaterial({ color: (on ? BULB_ON : BULB_OFF).clone(), toneMapped: false }), bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), bulb);
  // (The shadow lamp's light exactly: over the table in focus, `shadowSpot` stands in for it.)
  const spot = new THREE.SpotLight(LAMP.color, on ? LAMP.power : 0, 9, LAMP.angle, LAMP.penumbra, LAMP.decay);
  // (The rig hangs from the ceiling's rose: it sways about it.)
  rig.position.set(0, CEILING, 0.1);
  rose.position.y = -0.015; cord.position.y = -(CEILING - LAMP.y) / 2; cap.position.y = -(CEILING - LAMP.y) + 0.12; shade.position.y = -(CEILING - LAMP.y); bulbMesh.position.y = -(CEILING - LAMP.y) - 0.06;
  spot.position.y = -(CEILING - LAMP.y) - 0.08; spot.target.position.set(0, -CEILING, -0.05);
  // The haze: an open cone under the shade, faint, brighter toward the lamp and where it is seen edge on.
  const haze = uniform(on ? 1 : 0, 'float'), hazeMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  hazeMat.colorNode = vec3(1.0, 0.9, 0.76);
  // as a pale triangle on the wall.)
  // (Strongest about two thirds up, fading to nothing at the shade and at the table: no hard apex, no hard foot.)
  const along = uv().y, swell = along.mul(along.oneMinus()).mul(4).pow(0.7);
  hazeMat.opacityNode = normalView.dot(positionViewDirection).abs().pow(3).mul(swell).mul(haze).mul(0.022);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.25, LAMP.y - TABLE.top - 0.15, 40, 1, true), hazeMat);
  cone.position.y = LAMP.y - (LAMP.y - TABLE.top - 0.15) / 2 - 0.05; cone.visible = on;
  rig.add(rose, cord, cap, shade, bulbMesh, spot, spot.target);
  return { rig, spot, bulb, haze, cone };
}

/** The wood's grain for the tables' tops. */
const woodGrain = (): THREE.Texture => {
  const t = paint(512, 512, p => {
    p.fill('#6a4a2c');
    for (let k = 0; k < 420; k++) { const y = (k * 97.3) % 512, l = 60 + ((k * 53) % 400), x = (k * 191) % 512; p.line(x, y, x + l, y + ((k % 5) - 2), k % 3 ? 'rgba(40,24,10,.16)' : 'rgba(150,110,70,.10)', 1 + (k % 3)); }
  }).texture;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1.8);
  return t;
};

/** The room's concrete maps, packed (tools/bake/pack.ts, from assets/room: generated, seamless), by their name. */
const CONCRETE: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../packed/room/*.ktx2', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.ktx2$/g, ''), url]));

/** A surface's concrete: its colour, normal, and occlusion-roughness maps. */
interface Maps { albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture }

/** Surface `name`'s maps (floor, wall), read with `ktx2`, repeating. */
async function mapsOf(ktx2: KTX2Loader, name: 'floor' | 'wall'): Promise<Maps> {
  const load = async (m: string, srgb: boolean) => {
    const t = await ktx2.loadAsync(CONCRETE[`${name}_${m}`]!);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const [albedo, normal, orm] = await Promise.all([load('albedo', true), load('normal', false), load('orm', false)]);
  return { albedo, normal, orm };
}

/** Concrete laid by the world's own place (no stretched UVs: `plane` the two world axes it runs along), a tile every
 * `tileM` m, with nothing seen to repeat: a second reading of the maps turned and scaled, blended in under a slow noise
 * mask, and a broad tonal drift over the whole surface (the owner: "the repeating texture ... is dreadful"); `tone`
 * darkens or lightens it. */
function concrete(maps: Maps, tileM: number, plane: 'xz' | 'xy' | 'zy', tone: number, contrast = 1): THREE.MeshStandardNodeMaterial {
  const p = positionWorld, at = plane === 'xz' ? p.xz : plane === 'xy' ? p.xy : p.zy, uv1 = at.div(tileM);
  const cos = Math.cos(0.61), sin = Math.sin(0.61);
  const uv2 = vec2(uv1.x.mul(cos).sub(uv1.y.mul(sin)), uv1.x.mul(sin).add(uv1.y.mul(cos))).mul(0.73).add(vec2(0.31, 0.17));
  const mask = smoothstep(0.3, 0.7, mx_noise_float(at.mul(0.21)).mul(0.5).add(0.5));
  const drift = mx_noise_float(at.mul(0.06).add(vec2(3.1, 7.7))).mul(0.5).add(0.5).mul(0.34).add(0.83);
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  // (`contrast` below 1 pulls the maps toward their own mean, read from their smallest level: a fine, quiet aggregate.)
  const mean = texture(maps.albedo, vec2(0.5, 0.5)).level(float(12)).rgb, read = mix(texture(maps.albedo, uv1), texture(maps.albedo, uv2), mask).rgb;
  mat.colorNode = mix(mean, read, float(contrast)).mul(drift).mul(tone);
  const orm = mix(texture(maps.orm, uv1), texture(maps.orm, uv2), mask);
  mat.roughnessNode = orm.g; mat.aoNode = orm.r;
  // (The normals from the first reading only: the turned one's tangent frame is turned too.)
  mat.normalNode = normalMap(texture(maps.normal, uv1).rgb);
  return mat;
}

/** The map room for `seats` (the first the order of play's first; their chapters' missions in `missions`, laid over
 * the table `b`), the full table's lamp casting shadows where `shadows`. */
export async function buildRoom(seats: readonly Seat[], missions: Readonly<Record<string, Mission>>, b: Balance, shadows: boolean, ktx2: KTX2Loader): Promise<Room> {
  const haze = new THREE.Scene(), scene = new THREE.Scene(), n = seats.length, xOf = (k: number) => k * SPACING, end = xOf(n - 1) + 3.1, start = -3.2, span = end - start;
  // (Its shadow pass's material keeps its version: src/render/look/steadyShadowPass.ts.)
  steadyShadowPass(scene);
  scene.background = new THREE.Color(0x07080a);
  scene.fog = new THREE.Fog(0x07080a, 18, 42);
  // The bunker: floor, back wall, end wall, ceiling and its beams; a painted guard stripe along the walk.
  const [floorMaps, wallMaps] = await Promise.all([mapsOf(ktx2, 'floor'), mapsOf(ktx2, 'wall')]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span, 14), concrete(floorMaps, 1.6, 'xz', 0.42, 0.4));
  floor.rotation.x = -Math.PI / 2; floor.position.set(start + span / 2, 0, 3.7); floor.receiveShadow = true;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(span, CEILING), concrete(wallMaps, 2.5, 'xy', 0.62));
  wall.position.set(start + span / 2, CEILING / 2, WALL_Z); wall.receiveShadow = true;
  const endWall = new THREE.Mesh(new THREE.PlaneGeometry(14, CEILING), concrete(wallMaps, 2.5, 'zy', 0.62));
  endWall.rotation.y = -Math.PI / 2; endWall.position.set(end, CEILING / 2, 3.7);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(span, 14), concrete(wallMaps, 2.5, 'xz', 0.45));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(start + span / 2, CEILING, 3.7);
  scene.add(floor, wall, endWall, ceiling);
  const beamMat = concrete(wallMaps, 2.5, 'zy', 0.5);
  for (let x = start + 1.2; x < end; x += SPACING / 2) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 14), beamMat);
    beam.position.set(x, CEILING - 0.2, 3.7); beam.receiveShadow = true;
    scene.add(beam);
  }
  // The ceiling's caged lamps over the tables, dimmed for the night (light enough to give the ceiling a shape); the
  // extinguisher by the door.
  const ext = extinguisher();
  ext.rotation.y = -Math.PI / 2; ext.position.set(end - 0.02, 0.55, 3.6);
  scene.add(ext);
  for (let x = start + 1.2 + SPACING * 1.25; x < end - 1; x += SPACING) { const cage = cageLamp(); cage.position.set(x, CEILING - 0.4, 1.4); scene.add(cage); }
  const stripe = paint(512, 32, p => { p.fill('#161616'); for (let x = -32; x < 512; x += 64) { p.g.fillStyle = '#c9a91a'; p.g.beginPath(); p.g.moveTo(x, 32); p.g.lineTo(x + 32, 0); p.g.lineTo(x + 64, 0); p.g.lineTo(x + 32, 32); p.g.fill(); } p.grain(0.3, 4); }).texture;
  stripe.wrapS = THREE.RepeatWrapping; stripe.repeat.set(span / 1.6, 1);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(span, 0.1), new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.9 }));
  walk.rotation.x = -Math.PI / 2; walk.position.set(start + span / 2, 0.002, 2.1);
  scene.add(walk);

  // The light: the sky's fill, the ceiling's tubes, the full table's shadow lamp (moved to it), the map's picture light, the desk lamp, the
  // red lamp by the door. (The light count never changes: a lamp off is a lamp at 0.)
  scene.add(new THREE.HemisphereLight(FILL.sky, FILL.ground, FILL.power));
  // The bunker's ceiling tubes, low and cool, from the walk: what models a sheet's folds under a lamp that is off.
  const tubes = new THREE.DirectionalLight(0xcfd8e0, 0.32);
  tubes.position.set(-3, 5, 5); tubes.target.position.set(0, 0, -1);
  scene.add(tubes, tubes.target);
  const shadowSpot = new THREE.SpotLight(LAMP.color, LAMP.power, 9, LAMP.angle, LAMP.penumbra, LAMP.decay);
  shadowSpot.castShadow = shadows; shadowSpot.shadow.mapSize.set(1024, 1024); shadowSpot.shadow.bias = -0.0008; shadowSpot.shadow.camera.near = 0.5; shadowSpot.shadow.camera.far = 6;
  scene.add(shadowSpot, shadowSpot.target);
  const alarm = new THREE.PointLight(0xff3b28, 2.4, 7, 2), alarmBulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.35, 0.25), toneMapped: false })), cage = box(0.2, 0.2, 0.12, 0x2a2c28, { r: 0.02 });
  alarm.position.set(end - 0.3, 2.65, 2.7); alarmBulb.position.set(end - 0.08, 2.65, 2.7); cage.position.set(end - 0.04, 2.65, 2.7);
  scene.add(alarm, alarmBulb, cage);

  await nextFrame();
  // The end wall's situation map, lit by its own picture light; the chapters' places ringed on it.
  const map = situationMap(3.6, 2.2, seats.filter(s => s.chapter).map((s, k) => ({ u: 0.38 + 0.12 * k, v: 0.62 - 0.36 * k, n: s.n })));
  map.rotation.y = -Math.PI / 2; map.position.set(end - 0.03, 2.35, -0.6);
  const mapLight = new THREE.SpotLight(0xffe6c0, 14, 7, 0.75, 0.6, 1.4);
  mapLight.position.set(end - 2.2, 4.4, -0.6); mapLight.target.position.set(end, 2.35, -0.6);
  scene.add(map, mapLight, mapLight.target);

  await nextFrame();
  // By the end wall: the door under the red lamp, crates stacked beside it.
  const door = bunkerDoor(seats.length + 7), stack = crates(5, 3);
  door.rotation.y = -Math.PI / 2; door.position.set(end - 0.02, 0, 2.7);
  stack.rotation.y = -Math.PI / 2 + 0.08; stack.position.set(end - 0.55, 0, 4.4);
  scene.add(door, stack);

  await nextFrame();
  // Along the back wall: cable trays near the ceiling, a radio desk, filing cabinets, the status board and the clock.
  const tray = cableTray(span - 0.4);
  tray.position.set(start + span / 2, 4.15, WALL_Z + 0.16);
  scene.add(tray);
  const desk = radioDesk(), seatAt = chair(), deskAt = xOf(0) + SPACING / 2;
  desk.position.set(deskAt, 0, WALL_Z + 0.42);
  seatAt.position.set(deskAt - 0.15, 0, WALL_Z + 1.05); seatAt.rotation.y = Math.PI + 0.5;
  const deskLamp = new THREE.PointLight(0xffd9a0, 1.6, 2.6, 2);
  deskLamp.position.set(deskAt - 0.62, 1.0, WALL_Z + 0.3);
  // (The radio's cable drops from the tray in the gap between two chapters' boards (each 3 m wide over its seat): one
  // hung in front of the next board hid a letter of its name, LÜBECK's C.)
  const gap = SPACING / 2 - 1.5;
  scene.add(desk, seatAt, deskLamp, droppedCable(new THREE.Vector3(deskAt + gap * 0.6, 4.12, WALL_Z + 0.1), new THREE.Vector3(deskAt + gap * 0.75, 0.95, WALL_Z + 0.12)));
  for (let k = 1; k < n; k++) {
    for (let j = 0; j < (k % 2 ? 2 : 1); j++) { const cab = filingCabinet(k * 2 + j); cab.position.set(xOf(k) + SPACING / 2 - 0.26 + j * 0.5, 0, WALL_Z + 0.33); scene.add(cab); }
  }
  const clock = wallClock();
  clock.group.position.set(deskAt + 1.05, 2.75, WALL_Z + 0.04);
  const board = statusBoard([]);
  board.group.position.set(deskAt - 0.15, 2.05, WALL_Z + 0.03);
  board.group.scale.setScalar(1.3);
  scene.add(clock.group, board.group);

  await nextFrame();
  // The seats.
  const grain = woodGrain(), built: Built[] = [];
  const seatOf = (seat: Seat, k: number): Built => {
    const x = xOf(k), open = seat.state === 'open', frame = tableFrame(grain), far = new THREE.Group(), lamp = hungLamp(open);
    frame.position.x = x;
    lamp.cone.position.x = x; lamp.cone.position.z = 0.1; haze.add(lamp.cone);
    far.position.set(x, 0, 0);
    lamp.rig.position.x = x;
    const plate = box(BOARD.w, 0.58, 0.04, 0x4c5136, { rough: 0.7, metal: 0.25, r: 0.01 }), px = Math.round(((BOARD.w - 0.06) / 0.55) * 300);
    const art = paint(px, 300, p => drawBoard(p, seat)), front = face(BOARD.w - 0.06, 0.55, art.texture);
    const glow = paint(px, 300, p => drawNeed(p, seat)), shine = face(BOARD.w - 0.06, 0.55, glow.texture, 1.3);
    const bx = x + BOARD.shift;
    plate.position.set(bx, BOARD_Y, WALL_Z + 0.03); front.position.set(bx, BOARD_Y, WALL_Z + 0.0505); shine.position.set(bx, BOARD_Y, WALL_Z + 0.052);
    const hit = new THREE.Object3D(); hit.position.set(x, TABLE.top + 0.25, -0.2);
    scene.add(frame, far, lamp.rig, plate, front, shine, hit);
    let lock: THREE.Group | null = null;
    if (!open) { lock = padlock(); lock.position.set(x, TABLE.top - 0.01, TABLE.d / 2 + 0.03); scene.add(lock); }
    return { seat, x, spot: lamp.spot, bulb: lamp.bulb, haze: lamp.haze, cone: lamp.cone, lampRig: lamp.rig, board: art, glow, frame, far, relief: null, edge: null, sheet: null, lock, hit, unlockAt: -1 };
  };
  // (A frame drawn between seats, as between the room's other parts: built again behind the result, the room must not
  // hold the page's frames.)
  for (const [k, seat] of seats.entries()) { built.push(seatOf(seat, k)); await nextFrame(); }
  /** The seat the shadow lamp stands over (-1: none yet); the seat it is being handed to, and when that began. */
  let fullAt = -1, handTo = -1, handAt = 0;
  /** The far tables' building, one call after another (buildFar). */
  let farQueue: Promise<void> = Promise.resolve();
  /** Each seat's chapter table, where one is set (place). */
  const tables: (THREE.Group | null)[] = built.map(() => null);
  /** The shadow lamp over seat `k`, that seat's own lamp off (the same light, moved), the last seat's own back on. */
  const lampOver = (k: number) => {
    const was = built[fullAt];
    if (was && fullAt !== k) was.spot.intensity = was.seat.state === 'open' ? LAMP.power : 0;
    fullAt = k;
    const q = built[k];
    if (!q) return;
    shadowSpot.intensity = q.spot.intensity > 0 || q.seat.state === 'open' ? LAMP.power : 0;
    q.spot.intensity = 0;
    shadowSpot.position.set(q.x, LAMP.y - 0.08, 0.1); shadowSpot.target.position.set(q.x, 0, 0.05);
  };

  const room: Room = {
    scene, haze, x: xOf, hits: built.map(q => q.hit),
    buildFar(k) {
      // (One call at a time: a later call finds the tables an earlier one built, and builds only those still missing.)
      farQueue = farQueue.then(async () => {
        for (const [j, q] of built.entries()) {
          if ((k !== undefined && j !== k) || q.seat.state === 'open') continue;
          // (Built: a chapter's relief made, or a seat to come's lump.)
          if (q.seat.chapter ? q.relief : q.far.children.length) continue;
          await farTable(q);
        }
      });
      return farQueue;
    },
    lumps() {
      farQueue = farQueue.then(async () => { for (const q of built) if (!q.far.children.length) await farTable(q, true); });
      return farQueue;
    },
    place(k, g) {
      const q = built[k];
      if (!q) return;
      tables[k]?.removeFromParent();
      tables[k] = g;
      g.position.x = xOf(k);
      g.visible = q.seat.state === 'open';
      q.far.visible = !g.visible;
      scene.add(g);
    },
    reveal(k) {
      const q = built[k], g = tables[k];
      if (!q || !g) return;
      g.visible = true; q.far.visible = false;
    },
    focus(k, t) {
      if (fullAt < 0) { lampOver(k); return; }
      if (k === fullAt && handTo < 0) return;
      handTo = k; handAt = t;
    },
    unlock(k, t) { const q = built[k]; if (q && q.seat.state === 'locked') q.unlockAt = t; },
    status: lines => board.show(lines),
    update(t) {
      clock.set(new Date());
      for (const [k, q] of built.entries()) {
        q.lampRig.rotation.z = Math.sin(t * 1.1 + k * 1.7) * 0.012; q.lampRig.rotation.x = Math.sin(t * 0.8 + 1 + k) * 0.008;
        if (q.unlockAt >= 0) unlocking(k, q, t - q.unlockAt);
      }
      // The shadow lamp's hand-over: the shadows out on the table left, the light moved (the same light), in on the next.
      if (handTo >= 0) {
        const u = t - handAt;
        if (u >= SHADOW_HAND_S && fullAt !== handTo) lampOver(handTo);
        shadowSpot.shadow.intensity = u < SHADOW_HAND_S ? 1 - u / SHADOW_HAND_S : Math.min(1, (u - SHADOW_HAND_S) / SHADOW_HAND_S);
        if (u >= 2 * SHADOW_HAND_S) handTo = -1;
      }
      shadowSpot.position.x = (built[fullAt]?.x ?? 0) + Math.sin(t * 1.1 + fullAt * 1.7) * 0.012 * (CEILING - LAMP.y);
    },
  };

  /** A locked or coming seat's table: a locked chapter's relief, made and set exactly as its chapter's table's (the same
   * size, place and heights: tableScene.ts buildTable), plaster under its sheet, the paint swept in by its unlocking; or
   * a sheet over a lump for a chapter to come, or (`isLump`) for any seat until its own is made. */
  async function farTable(q: Built, isLump = false): Promise<void> {
    // (Its lump taken off first, where one stood in for it.)
    q.far.clear();
    q.sheet = null;
    const t = new THREE.Group();
    t.position.set(0, TABLE.top + 0.03, TABLE.reliefZ);
    if (q.seat.chapter && !isLump) {
      const c = q.seat.chapter, relief = await makeRelief(c.area, chapterPlaces(c, missions, b), TABLE.relief, 0x5a5548);
      // Plaster to paint, swept from the west along a brushed edge: `edge` below the sheet's start all plaster, 1.3 all paint.
      const map = (relief.mesh.material as THREE.MeshStandardMaterial).map!, edge = uniform(q.seat.state === 'open' ? 1.3 : -0.4, 'float');
      const at = uv().x.mul(0.85).add(uv().y.mul(0.15)).add(mx_noise_float(uv().mul(vec2(14, 7))).mul(0.07));
      const mat = new THREE.MeshStandardNodeMaterial({ roughness: SWEEP.dry, metalness: 0 });
      // Its paint: the area's baked look where it has one (the world as the battle draws it, the main table's look),
      // its cut read off the whole area's picture; else the relief's own painted map.
      const baked = await bakedLook(c.area, ktx2);
      const paint = baked ? (() => { const u = bakedUv(baked, relief.cut); return texture(baked.map, uv().mul(vec2(...u.scale)).add(vec2(...u.offset))); })() : texture(map);
      if (baked) map.dispose();
      // (The bake is an unlit picture, brighter than the room's paint: toned down, so the lamp's pool and its falloff
      // read across it as across the wood, not a flat print on the desk.)
      mat.colorNode = mix(color(PLASTER), paint.rgb.mul(baked ? baked.paint : FAR.paint), edge.sub(at).div(0.05).clamp(0, 1));
      (relief.mesh.material as THREE.Material).dispose();
      relief.mesh.material = mat;
      t.add(relief.mesh);
      q.far.add(reliefPlinth(relief.d), t);
      q.relief = relief; q.edge = edge;
      q.sheet = dustSheet(relief, q.seat.n); t.add(q.sheet);
    } else {
      q.sheet = dustSheet(null, q.seat.n);
      t.add(q.sheet);
      q.far.add(reliefPlinth(1.05), t);
    }
  }

  /** The plinth under a relief `d` m deep, as the chapter's table has it (tableScene.ts buildTable). */
  function reliefPlinth(d: number): THREE.Mesh {
    const plinth = box(TABLE.relief + 0.08, 0.03, d + 0.08, 0x1d1c19, { r: 0.006 });
    plinth.position.set(0, TABLE.top + 0.015, TABLE.reliefZ);
    return plinth;
  }

  /** Seat `q` (the `k`-th) `u` s into its unlocking. */
  function unlocking(k: number, q: Built, u: number): void {
    const into = (span: readonly [number, number]) => Math.min(1, Math.max(0, (u - span[0]) / (span[1] - span[0])));
    // The padlock: its shackle springs, then it drops to the floor and lies there.
    if (q.lock) {
      const spring = into([UNLOCK.lock[0], UNLOCK.lock[0] + 0.12]), drop = into([UNLOCK.lock[0] + 0.2, UNLOCK.lock[1]]);
      (q.lock.children[2] as THREE.Mesh).position.y = -0.105 + 0.03 * spring;
      // (To the floor: its body's foot 0.3 m under its top, drawn half as large again.)
      q.lock.position.y = TABLE.top - 0.01 - (TABLE.top - 0.31) * drop * drop;
      q.lock.rotation.z = 1.2 * drop; q.lock.rotation.x = 0.4 * drop;
    }
    // The lamp: a tungsten red first, full in about a second, a stutter as it catches.
    const warm = into(UNLOCK.lamp), stutter = u > UNLOCK.lamp[0] && u < UNLOCK.lamp[0] + 0.4 ? (Math.sin(u * 60) > 0.2 ? 1 : 0.3) : 1, w = warm * stutter;
    const power = LAMP.power * warm * warm * stutter;
    if (k === fullAt) shadowSpot.intensity = power; else q.spot.intensity = power;
    q.bulb.color.setRGB(0.05 + 3.95 * w, 0.045 + 3.555 * warm ** 1.8 * stutter, 0.04 + 2.96 * warm ** 2.6 * stutter);
    q.haze.value = warm * warm * stutter;
    q.cone.visible = q.haze.value > 0.01;
    // The sheet pulled off toward the wall, lifting, then gone.
    if (q.sheet) {
      const off = into(UNLOCK.sheet), e = off * off;
      q.sheet.position.set(0, 0.3 * Math.sin(Math.PI * off), -1.6 * e);
      q.sheet.rotation.x = -0.5 * e;
      q.sheet.visible = off < 1;
    }
    // The paint swept across the plaster.
    if (q.edge) q.edge.value = -0.4 + 1.7 * into(UNLOCK.paint);
    // The board: open now, its padlock and figures gone.
    if (u >= UNLOCK.board && q.seat.state === 'locked') {
      q.seat = { ...q.seat, state: 'open' };
      q.board.redraw(p => drawBoard(p, q.seat)); q.glow.redraw(p => drawNeed(p, q.seat));
    }
    if (u >= UNLOCK.end) q.unlockAt = -1;
  }

  return room;
}
