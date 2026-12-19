/**
 * The operations room's light (in the strike video game; the ops-room main screen, `?room=ops`, P2; the owner,
 * 2026-12-17: the room lit by its projectors; the owner's York round, 2026-12-18: the three-projector rule dropped, a
 * dim working light from the ceiling's fluorescent troughs and the see-through map's glow added, darker than the York
 * photo so the screen, the table and the glowing map stand out).
 *
 * - **The table's projector** is the chapter screen's lamp (src/ui/table/projector.ts: a spot light whose colorNode
 *   throws the light's cut-corner frame and the mission slide), its frame laid on the map alone, a sharp-edged
 *   rectangle. Only the relief, the world laid in and the map table see it: every room material is given its own
 *   lights (`lightsNode`) without it, so the pool never spills onto the floor or the chairs and the lamp's two
 *   textures are not added to the room's materials (WebGPU's 16 a stage). Its shadows are the room's only ones.
 * - **The screens' projectors**: their picture is drawn in each screen's face (src/ui/board/whiteboard.ts `world`);
 *   a spot light each (no shadow) with the light's frame as its map, the frame and a soft halo round it, spills onto
 *   the fabric's border and the wall round each screen, as strong as its screen is pulled down.
 * - **The baked bounce** (roomLightmap.ts, P6; the AAA round of 2026-12-19: the indirect light alone): every mesh the
 *   lightmap covers (the shell, the props, the map table, the screen's fabric) keeps the live lights' direct light and
 *   shadows (roomLiveLights.ts: the troughs, the map, the felt's wash, the desk lamp) and takes its bounce from the bake
 *   instead of the live hemisphere fill and the point bounces: the screen's and the table's tinted by their projector's
 *   state and slide (roomBounce.ts), the always-on light's baked in its colour at the live layout's levels
 *   (opsLayout.json `liveLight`). What it does not cover (a grey box) keeps the stand-in: the fill and a soft point light (no shadow) in
 *   front of the screen and over the map, each as strong and as coloured as what its bright area throws back. Without
 *   live lights (none given), the bake's meshes are lit by it and the screens' spill alone.
 * - **The lit faces**: the see-through map's perspex (its map lit from behind) and the troughs' opal covers are drawn
 *   unlit, as bright as GLOW gives them.
 *
 * The screens' lights and the fill are not in the scene (the scene's own lights are what every other material, the
 * relief's and the world's, is lit by: the lamp alone); their matrices are set here, once (they never move).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { float, length, lights, materialColor, mrt, saturate, smoothstep, uv, vec3, vec4 } from 'three/tsl';
import { tuned } from '../../render/core/flags';
import { bounceOf, type ProjectorLight } from './roomBounce';
import { markRoom } from '../table/relief';
import { projectorOf, type ScreenName, type ScreenPlace } from './roomScreens';
import { bounceNode, layLightmap } from './roomLightmap';
import { opsLayout } from './opsLayout';

/** A screen projector's spill: its light at a screen fully down (decay 0, as the table's lamp: the light's own
 * strength, not its distance's), the halo's size over the frame's and its strength, the frame's share of the spot's
 * cone, its colour (the table lamp's: one kind of projector). */
const SPILL = { power: 0.55, halo: 1.45, haloLight: 0.22, frame: 0.62, color: 0xfff6ea } as const;

/** The light's frame for a screen's spot, its texels a side. */
const FRAME_PX = 256;

/** Where each bounce light stands: out in front of its screen's middle, and over the map's middle, m. */
const BOUNCE_AT = { screenOut: 0.9, mapUp: 0.7 } as const;

/** The baked bounce's tints from roomBounce.ts's (a point light's strength, candela) to a bright area's radiance, set
 * by eye against the mock-up R5: the screens', and the table's (its map's green kept from tinting the walls). */
const BAKED = { gain: tuned('bounceGain', 12), table: tuned('bounceTable', 0.75) } as const;

/** The lit faces' look (the York round): the see-through map's perspex drawn this bright (its picture's lines), the
 * troughs' opal covers in a warm white this bright. (Their light on the room is the live lights' and the bake's.) */
const GLOW = {
  board: { face: tuned('boardFace', 1.6) },
  ceiling: { rgb: [1, 0.94, 0.82], face: tuned('troughFace', 3) },
} as const;

/** How much brighter than its picture the see-through map draws its mission lamps' warm light (1: three times as bright). */
const LAMP_BOOST = tuned('boardLamps', 2);

/** The lit faces (opsRoom.ts propSpots' kept meshes): the see-through map's perspex and the troughs' covers. */
const LIT_FACE = { board: /^ops room york board map$/, trough: /^ops room trough diffuser \d+$/ } as const;

/** The blue felt behind the see-through map (opsRoom.ts propSpots' kept mesh) and the live light washing it alone
 * (roomLiveLights.ts). */
const FELT = 'ops room board felt', WASH_LIGHT = 'ops room live felt wash';

/** The name of the map table's holder (roomModules.ts roomOf): its materials keep the table's lamp. */
const MAP_TABLE = 'ops room map table';

/** The room's lights, and their state set each frame from the projectors'. */
export interface RoomLights {
  /** The projectors' state now: each screen's (its board's light) and the table's (its lamp on, 0 to 1). */
  set(left: ProjectorLight, middle: ProjectorLight, table: number): void;
  /** The screens' spill lights and the fill (not in the scene). */
  readonly own: readonly THREE.Light[];
  dispose(): void;
}

/** The cut-corner frame with its halo, for a screen spot's map: the frame `SPILL.frame` of the picture, its soft
 * halo round it. */
function paintFrame(): HTMLCanvasElement {
  const n = FRAME_PX, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d')!;
  const octagon = (share: number) => {
    const w = n * share, x = (n - w) / 2, cut = w * 0.11;
    g.beginPath(); g.moveTo(x + cut, x); g.lineTo(x + w - cut, x); g.lineTo(x + w, x + cut); g.lineTo(x + w, x + w - cut);
    g.lineTo(x + w - cut, x + w); g.lineTo(x + cut, x + w); g.lineTo(x, x + w - cut); g.lineTo(x, x + cut); g.closePath();
  };
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
  const halo = Math.round(255 * SPILL.haloLight);
  g.save(); g.filter = `blur(${Math.round(n * 0.06)}px)`; g.fillStyle = `rgb(${halo},${halo},${halo})`; octagon(Math.min(0.94, SPILL.frame * SPILL.halo)); g.fill(); g.restore();
  g.save(); g.filter = `blur(${Math.round(n * 0.004)}px)`; g.fillStyle = '#fff'; octagon(SPILL.frame); g.fill(); g.restore();
  return c;
}

/** `m` as a node material: itself if it is one, else a standard node material with its values (a file's material). */
function asNodeMaterial(m: THREE.Material): THREE.Material {
  if ((m as THREE.MeshStandardNodeMaterial).isNodeMaterial || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
  const n = new THREE.MeshStandardNodeMaterial() as unknown as Record<string, unknown>, from = m as unknown as Record<string, unknown>;
  for (const key in from) n[key] = from[key];
  return n as unknown as THREE.Material;
}

/** The unlit material of the lit face `mesh` (the see-through map's clear perspex: its own lines, added over the felt
 * behind it; a trough's cover: white),
 * as bright as GLOW gives it; one a kind, kept in `made`. */
function litFace(mesh: THREE.Mesh, made: Map<string, THREE.Material>): THREE.Material {
  const isBoard = LIT_FACE.board.test(mesh.name), key = isBoard ? 'lit board' : 'lit trough', had = made.get(key);
  if (had) return had;
  const was = mesh.material as THREE.MeshStandardMaterial, m = new THREE.MeshBasicNodeMaterial();
  // (The map's pane is clear perspex (the owner, 2026-12-19): its picture's lines on black, added over what is behind it,
  // the blue felt on the wall; black adds nothing, so the pane shows the felt through it.)
  if (isBoard) {
    m.map = was.map ?? was.emissiveMap; m.color.setScalar(GLOW.board.face);
    m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false;
    // (Nothing added to the chain's albedo, its mark, or its normal (alpha 0: additive blending scales by it): the felt behind keeps
    // the room's mark, so it is toned as the felt round the pane is (tableChain.ts), the pane clear.)
    m.mrtNode = mrt({ albedo: vec4(0, 0, 0, 0), normal: vec4(0, 0, 0, 0) });
    // (Its mission lamps, its only warm colours, brighter than the picture can hold: over the felt's washed foot they
    // faded (the lead, 2026-12-19).)
    m.colorNode = materialColor.mul(float(1).add(saturate(materialColor.r.sub(materialColor.b).mul(4)).mul(LAMP_BOOST)));
  } else m.color.setRGB(...GLOW.ceiling.rgb).multiplyScalar(GLOW.ceiling.face);
  m.name = key; made.set(key, m);
  return m;
}

/** The props' contact-shadow cards (gen_ops_props.py CARDS: the AAA pass, 2026-12-19): their material's name, their
 * darkness at their middle and where the falloff to their edge starts (a share of the way out). */
const CONTACT = { name: 'contact', dark: tuned('contactDark', 0.7), core: 0.5 } as const;

/** The contact cards' material: unlit black, see-through, darkest at the card's middle, gone at its edge, marked as the
 * room's. One for every card, kept in `made`. */
function contactCard(made: Map<string, THREE.Material>): THREE.Material {
  const had = made.get(CONTACT.name);
  if (had) return had;
  const m = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false });
  const d = length(uv().sub(0.5).mul(2));
  m.opacityNode = float(CONTACT.dark).mul(float(1).sub(smoothstep(CONTACT.core, 1, d)));
  // (Marked as the room's, its normal its own: the chain's targets other than its picture are written, not blended, and
  // a card lies flat on the surface it darkens, so its normal is that surface's.)
  markRoom(m as unknown as THREE.MeshStandardNodeMaterial);
  m.name = 'contact card'; made.set(CONTACT.name, m);
  return m;
}

/** The felt's even fill added to its emission `base` (the owner, 2026-12-19: the drape behind the map a dim, even navy
 * that never draws the eye, the wash under it faint): a uniform light of colour `rgb` times `fill` (radiance, linear;
 * opsLayout.json `liveLight.felt`; 0 or none: no fill), on the drape alone. (Not its albedo times it: the felt's dye is
 * so deep a blue that no fill brought out the navy's green and red.) */
function feltFill(base: THREE.Node | null): THREE.Node | null {
  const f = opsLayout().liveLight.felt;
  if (!f || f.fill <= 0) return base;
  const term = vec3(...f.rgb).mul(f.fill);
  return (base ? vec3(base as never).add(term) : term) as unknown as THREE.Node;
}

/** The live mode's lights (`?room=ops&live=1`, roomLiveLights.ts: the troughs' and the map's area lights, the
 * hemisphere fill) and the projectors' bounce's scale. */
interface LiveLight { lights: readonly THREE.Light[]; bounce: number }

/** The room's lights over the ops room `room` (its own materials given them), with the screens at `screens`, the
 * table's lamp `lamp` (in the scene) and the baked bounce `bounceMap` (roomLightmap.ts; null: the fill alone); with
 * the live lights `live`, their direct light given every room material too, the bake (if any) their bounce. */
export function createRoomLights(room: THREE.Object3D, screens: Partial<Record<ScreenName, ScreenPlace>>, lamp: THREE.SpotLight, map: THREE.Vector3, bounceMap: THREE.Texture | null, live?: LiveLight): RoomLights {
  const frame = new THREE.CanvasTexture(paintFrame());
  frame.colorSpace = THREE.SRGBColorSpace;
  const spots: Partial<Record<ScreenName, THREE.SpotLight>> = {};
  for (const name of ['left', 'middle'] as const) {
    const s = screens[name];
    if (!s) continue;
    const spot = new THREE.SpotLight(SPILL.color, 0, 0, 0.5, 0.15, 0), lens = projectorOf(s);
    spot.position.copy(lens); spot.target.position.copy(s.mid);
    // (The cone wide enough that the picture's frame (the board's PICTURE of the face, the face's width the slide's 4:3
    // of the screen's height) fills SPILL.frame of it, its map square.)
    const dist = lens.distanceTo(s.mid), half = (s.h * (4 / 3) * 0.84) / 2;
    spot.angle = Math.atan(half / SPILL.frame / dist);
    spot.map = frame; spot.castShadow = false;
    spot.name = `ops room ${name} screen projector`;
    spot.updateMatrixWorld(); spot.target.updateMatrixWorld();
    spots[name] = spot;
  }
  // The bounce: a point light in front of each screen, one over the map.
  const bounce = (name: string, at: THREE.Vector3) => {
    const l = new THREE.PointLight(0x000000, 1, 0, 2);
    l.name = `ops room ${name} bounce`; l.position.copy(at); l.castShadow = false; l.updateMatrixWorld();
    return l;
  };
  const off = (s: ScreenPlace | undefined) => (s ? s.mid.clone().addScaledVector(s.front, BOUNCE_AT.screenOut) : new THREE.Vector3(0, -100, 0));
  const fill = { left: bounce('left', off(screens.left)), middle: bounce('middle', off(screens.middle)), table: bounce('table', map.clone().add(new THREE.Vector3(0, BOUNCE_AT.mapUp, 0))) };
  const own = [...Object.values(spots), fill.left, fill.middle, fill.table, ...(live?.lights ?? [])] as THREE.Light[];
  // The room's materials lit by the screens' spill and the bounce; the map table's by the lamp and the bounce.
  // (The felt's wash (roomLiveLights.ts) lights the felt alone: an area light throws no shadow, and it lit the cabinets
  // and the walls round the board too.)
  const unwashed = (ls: THREE.Light[]) => ls.filter(l => l.name !== WASH_LIGHT);
  const roomLit = lights(unwashed(own)), feltLit = lights(own), tableLit = lights(unwashed([lamp, fill.left, fill.middle, fill.table, ...(live?.lights ?? [])])), table = room.getObjectByName(MAP_TABLE);
  // (The lightmapped meshes: the spill, or the lamp, and the baked bounce; no fill.)
  const baked = bounceMap ? layLightmap(room) : new Set<THREE.Mesh>(), lightmap = bounceMap ? bounceNode(bounceMap) : null;
  const spillLit = lights(Object.values(spots)), lampLit = lights([lamp]);
  // (Under the baked bounce, the live lights' direct light alone: the hemisphere fill and the point bounces are what the
  // bake gives instead.)
  const direct = (ls: THREE.Light[]) => ls.filter(l => !(l as THREE.HemisphereLight).isHemisphereLight && l !== fill.left && l !== fill.middle && l !== fill.table);
  const liveOwn = [lamp, ...(live?.lights ?? [])];
  const under = { room: lights(direct(unwashed(own))), felt: lights(direct(own)), table: lights(direct(unwashed(liveOwn))) };
  const tableMats = new Set<THREE.Material>();
  table?.traverse(o => { const m = (o as THREE.Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) tableMats.add(x); });
  // (The file's materials made node materials here, as the renderer would make them (three's NodeLibrary fromMaterial),
  // so their lights can be given; one each, shared by its meshes.)
  const made = new Map<string, THREE.Material>();
  room.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    if (LIT_FACE.board.test(mesh.name) || LIT_FACE.trough.test(mesh.name)) { mesh.material = litFace(mesh, made); mesh.castShadow = false; return; }
    if ((mesh.material as THREE.Material).name === CONTACT.name) { mesh.material = contactCard(made); mesh.castShadow = mesh.receiveShadow = false; return; }
    // (One node material a file's material and a light: a material shared by a lightmapped mesh and another is two.)
    const was = mesh.material, isBaked = baked.has(mesh) && lightmap !== null;
    const key = `${was.uuid} ${isBaked ? 'baked' : 'fill'}`, seen = [...made.keys()].some(k => k.startsWith(was.uuid));
    // (The felt a material of its own: the pack's dedup gives it the props' (the same values), and its lights are its own.)
    const isFelt = mesh.name === FELT;
    const m = isFelt ? asNodeMaterial(was).clone() : made.get(key) ?? (seen ? asNodeMaterial(was).clone() : asNodeMaterial(was));
    if (!isFelt) made.set(key, m);
    mesh.material = m;
    // (A screen's face (the board's) is unlit: its own picture.)
    if (!(m as THREE.MeshStandardNodeMaterial).lights) return;
    const nm = m as THREE.MeshStandardNodeMaterial, onTable = tableMats.has(was);
    if (isBaked && live) { nm.lightsNode = onTable ? under.table : isFelt ? under.felt : under.room; nm.emissiveNode = lightmap!.emissive; }
    else if (isBaked) { nm.lightsNode = onTable ? lampLit : spillLit; nm.emissiveNode = lightmap!.emissive; }
    else nm.lightsNode = onTable ? tableLit : isFelt ? feltLit : roomLit;
    if (isFelt) nm.emissiveNode = feltFill(nm.emissiveNode);
    // (Marked as the room's: its colours keep their hue through the tone map, tableChain.ts.)
    markRoom(m as THREE.MeshStandardNodeMaterial);
  });
  return {
    own,
    set(left, middle, tableOn) {
      if (spots.left) spots.left.intensity = SPILL.power * left.on;
      if (spots.middle) spots.middle.intensity = SPILL.power * middle.on;
      const b = bounceOf(left, middle, { on: tableOn });
      const k = live?.bounce ?? 1;
      fill.left.color.setRGB(...b.left).multiplyScalar(k); fill.middle.color.setRGB(...b.middle).multiplyScalar(k); fill.table.color.setRGB(...b.table).multiplyScalar(k);
      if (!lightmap) return;
      for (const c of ['middle', 'table'] as const) lightmap.tints[c].setRGB(...b[c]).multiplyScalar(BAKED.gain * (c === 'table' ? BAKED.table : 1) * k);
    },
    dispose() { frame.dispose(); for (const l of own) l.dispose(); },
  };
}
