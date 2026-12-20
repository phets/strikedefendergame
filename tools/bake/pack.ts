/**
 * (Runs on Node 23.6 or later, which runs TypeScript by stripping its types: `node tools/bake/pack.ts`.)
 *
 * The textures packed for the GPU (the owner's yes of 2026-11-25: KTX-Software's toktx and @gltf-transform/cli, dev
 * only): every model's and sheet's PNGs as KTX2 (Basis Universal), so the one-file build stays small and the GPU holds
 * them compressed. `npm run pack:assets` packs everything the look pages draw into packed/ (not committed: made from
 * the 3D MODELS expert's assets, which stay the source).
 *
 * - colour, occlusion-roughness-metalness and the weathering masks: ETC1S (small; their detail survives it);
 * - normal maps: UASTC where they carry hard detail (the T-72, the church, the trim sheet), all three channels kept (not
 *   toktx's --normal_mode, which moves Y into alpha: the shaders read RGB), ETC1S on the trees' leaves and bark (soft,
 *   and the trees' sets would otherwise be the largest);
 * - a species' two shapes in one file, their shared textures once (each tree file carried its own copy);
 * - the chimneys without their textures (they are drawn with the trim sheet's, which is packed on its own);
 * - the units' smoke points (assets/attach.json) as empty nodes `smoke_1`, `smoke_2` ... under each model's root;
 * - every level of the mip chain made here.
 *
 * Needs toktx (KTX-Software 4): KTX_BIN (the folder holding toktx.exe), else the PATH, else KTX-Software's own install
 * folder; without it the run stops at once, naming it and where to get it. A builder without it takes packed/ from a
 * checkout that has it: `npm run pack:copy -- <that checkout>` (tools/packCopy.mjs).
 *
 * @module
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
// @ts-expect-error: a tool's plain module, without types
import { unloadedHere } from '../packedNames.mjs';
import { delimiter, dirname, join } from 'node:path';

/** Where KTX-Software's installers put toktx (Windows, macOS with Homebrew, Linux). */
const KTX_DIRS = ['C:/Program Files/KTX-Software/bin', '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
/** toktx's folder: KTX_BIN, else one on the PATH, else an install folder; none if it is nowhere (the gltf-transform
 * CLI finds it with `where`/`which`, so it must be on the PATH its child processes get). */
export function toktxDir(): string | null {
  const exe = process.platform === 'win32' ? 'toktx.exe' : 'toktx';
  const dirs = [process.env.KTX_BIN, ...(process.env.PATH ?? '').split(delimiter), ...KTX_DIRS].filter((d): d is string => !!d);
  return dirs.find(d => existsSync(join(d, exe))) ?? null;
}
/** The error when toktx is missing: what it is, where to get it, and the way round it. */
export const NO_TOKTX = 'pack:assets needs toktx (KTX-Software 4.x), found neither in KTX_BIN, on the PATH nor in its install folder. '
  + 'Install it from https://github.com/KhronosGroup/KTX-Software/releases (Windows: KTX-Software-<version>-Windows-x64.exe, '
  + 'which puts it in C:/Program Files/KTX-Software/bin), or set KTX_BIN to the folder holding it. '
  + 'Or take packed/ from a checkout that has it: npm run pack:copy -- <that checkout>.';
/** toktx's folder on the PATH for the CLI's child processes (found when the run starts: packAll). */
const env = { ...process.env, PATH: `${toktxDir() ?? ''}${delimiter}${process.env.PATH ?? ''}` };
/** gltf-transform from this repository's dev dependencies. */
const CLI = join('node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');

/** A point in a model's own frame, glTF metres. */
type Point = readonly [number, number, number];
/** The units' smoke points by model id (3D MODELS' assets/attach.json). */
const SMOKE: Readonly<Record<string, { smoke: Point[] }>> = JSON.parse(readFileSync('assets/attach.json', 'utf8')).models;

/** Runs gltf-transform, quietly unless it fails. */
function gltf(...args: string[]): void {
  execFileSync(process.execPath, [CLI, ...args], { env, stdio: ['ignore', 'ignore', 'inherit'] });
}

/** Models (merged into one file when several, their shared textures kept once) packed: normals UASTC or ETC1S, the
 * rest ETC1S; or with no textures at all. */
export async function packModel(inputs: string[], output: string, normals: 'uastc' | 'etc1s' | 'none', texels?: number, smoke?: readonly Point[]): Promise<void> {
  mkdirSync(dirname(output), { recursive: true });
  const step = (k: number) => `${output}.step${k}.glb`;
  if (inputs.length > 1) gltf('merge', ...inputs, step(0));
  else gltf('copy', inputs[0]!, step(0));
  gltf('dedup', step(0), step(1));
  if (smoke?.length) await addSmoke(step(1), smoke);
  // Its textures down to `texels` a side, if given (a vehicle or aircraft drawn small on the screen).
  if (texels) { gltf('resize', step(1), step(0), '--width', String(texels), '--height', String(texels)); gltf('copy', step(0), step(1)); }
  if (normals === 'none') {
    // No textures: the model's geometry and materials only (drawn with textures packed elsewhere).
    const io = new NodeIO(), doc = await io.read(step(1));
    for (const m of doc.getRoot().listMaterials()) m.setBaseColorTexture(null).setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null);
    for (const t of doc.getRoot().listTextures()) t.dispose();
    await io.write(output, doc);
  }
  else if (normals === 'uastc') {
    gltf('uastc', step(1), step(2), '--slots', 'normalTexture', '--level', '2', '--rdo', '0.5', '--zstd', '18');
    gltf('etc1s', step(2), output, '--slots', '!normalTexture', '--quality', '160');
  } else gltf('etc1s', step(1), output, '--quality', '160');
  for (let k = 0; k < 3; k++) rmSync(step(k), { force: true });
}

/** Smoke points `smoke` added to model file `file` as empty nodes `smoke_1` ... under its root (extras
 * `{ attach: 'smoke' }`): where a damaged unit's smoke comes from. */
async function addSmoke(file: string, smoke: readonly Point[]): Promise<void> {
  const io = new NodeIO(), doc = await io.read(file);
  const root = doc.getRoot().getDefaultScene()!.listChildren()[0]!;
  smoke.forEach((p, k) => root.addChild(doc.createNode(`smoke_${k + 1}`).setTranslation([p[0], p[1], p[2]]).setExtras({ attach: 'smoke' })));
  await io.write(file, doc);
}

/** A loose PNG packed by its kind: a normal map UASTC (linear), colour ETC1S (sRGB), data ETC1S (linear); a sheet of
 * effect frames UASTC (linear: four independent data channels, which ETC1S's shared colour endpoints smear). */
export function packImage(input: string, output: string, kind: 'normal' | 'colour' | 'data' | 'sheet'): void {
  mkdirSync(dirname(output), { recursive: true });
  const common = ['--t2', '--genmipmap'];
  const args = kind === 'normal' || kind === 'sheet'
    ? [...common, '--encode', 'uastc', '--uastc_quality', '2', '--uastc_rdo_l', '0.5', '--zcmp', '18', '--assign_oetf', 'linear']
    : [...common, '--encode', 'etc1s', '--qlevel', '160', '--assign_oetf', kind === 'colour' ? 'srgb' : 'linear'];
  execFileSync('toktx', [...args, output, input], { env, stdio: ['ignore', 'ignore', 'inherit'] });
}

/** The vehicles' and the aircraft's textures, texels a side: drawn 20 to 200 px long in the world, 512 px wide in the
 * aircraft's window, 2048 carried four times the bytes for nothing seen (the lead: the one-file build over 50 MB). */
const VEHICLE_TEXELS = 1024;

/** A packed file's row in packed/sizes.json: the file, its sources, their sizes and its own, and (a packed model's)
 * each source's hash. */
interface Row { out: string; from: string[]; before: number; after: number; sha256?: Record<string, string> }
/** A file's size, bytes. */
const size = (f: string) => statSync(f).size;

/** The model packer for `rows`: packs models `ins` into `out` (packModel, with the model's smoke points) and adds its
 * row, `extra` naming the textures it was made from too. */
function modelPacker(rows: Row[]) {
  return async (out: string, ins: string[], normals: 'uastc' | 'etc1s' | 'none', extra: string[], texels?: number): Promise<void> => {
    await packModel(ins, out, normals, texels, SMOKE[out.replace(/^.*\/|\.glb$/g, '')]?.smoke);
    const from = [...ins, ...extra].filter(f => { try { statSync(f); return true; } catch { return false; } });
    // (Each source's hash: a shot tool refuses a packed model its checkout's sources no longer match: tools/packedFresh.mjs.)
    rows.push({ out, from, before: from.reduce((s, f) => s + size(f), 0), after: size(out), sha256: Object.fromEntries(from.map(f => [f, createHash('sha256').update(readFileSync(f)).digest('hex')])) });
  };
}
/** A model packer (modelPacker). */
type PackModel = ReturnType<typeof modelPacker>;

/** Copies `from` to `out` as it is and adds its row. */
function copyPacked(rows: Row[], from: string, out: string): void {
  mkdirSync(dirname(out), { recursive: true });
  copyFileSync(from, out);
  rows.push({ out, from: [from], before: statSync(from).size, after: statSync(out).size });
}

/** Packs loose PNG `from` to `out` by its kind (packImage) and adds its row. */
function packImageRow(rows: Row[], from: string, out: string, kind: 'normal' | 'colour' | 'data' | 'sheet'): void {
  packImage(from, out, kind);
  rows.push({ out, from: [from], before: size(from), after: size(out) });
}

/** Packs the trees, the forest and border props, the Herrenbrücke and Geisa's church. */
async function packScenery(model: PackModel): Promise<void> {
  const tex = (species: string) => readdirSync('assets/trees/textures').filter(f => f.startsWith(`${species}_`) && !f.endsWith('.json')).map(f => `assets/trees/textures/${f}`);
  for (const s of ['spruce', 'beech', 'oak']) await model(`packed/trees/${s}.glb`, [`assets/trees/${s}_a.glb`, `assets/trees/${s}_b.glb`], 'etc1s', tex(s));
  await model('packed/trees/apple.glb', ['assets/trees/apple_a.glb'], 'etc1s', tex('apple'));
  // The forest and roads props (assets/props/forest): timber piles, the hunting stand, kilometre posts, guard rails, whole and wrecked.
  await model('packed/props/forest_kit.glb', ['assets/props/forest/forest_kit.glb'], 'etc1s', ['albedo', 'normal', 'orm', 'cards'].map(m => `assets/props/forest/forest_${m}.png`));
  // (The church and the wall-foot kit with ETC1S normals too: seen from 100 m and more, their UASTC normals carried
  // 1.3 and 1.6 MB of the one-file build for nothing seen.)
  // The Herrenbrücke (Lübeck's BRIDGE): the standing bridge and its falls, one material on its own atlas (the falls one
  // skinned mesh and the clip `collapse`, as the house bakes).
  for (const f of ['herrenbruecke', 'herrenbruecke_collapse_a', 'herrenbruecke_collapse_a_far', 'herrenbruecke_collapse_b', 'herrenbruecke_collapse_b_far']) {
    await model(`packed/landmarks/${f}.glb`, [`assets/landmarks/herrenbruecke/${f}.glb`], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/landmarks/herrenbruecke/bridge_${m}.png`));
  }
  // The border props (assets/props/border): the watchtower, pillars, sandbags, wire, the fence, road blocks, whole and wrecked.
  await model('packed/props/border_kit.glb', ['assets/props/border/border_kit.glb'], 'etc1s', ['albedo', 'normal', 'orm', 'cards'].map(m => `assets/props/border/border_${m}.png`));
  // Observation Post Alpha's camp of 1985 (assets/landmarks/op-alpha), the Geisa campaign's big table's landmark set.
  await model('packed/landmarks/op_alpha.glb', ['assets/landmarks/op-alpha/op_alpha.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/landmarks/op-alpha/camp_${m}.png`));
  await model('packed/landmarks/geisa_church.glb', ['assets/landmarks/geisa-church/geisa_church.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/landmarks/geisa-church/church_${m}.png`));
}

/** The houses' and the landmarks' baked falls, copied as they are. */
function copyCollapses(rows: Row[]): void {
  // The houses' collapses (assets/destruction/house-collapse: seven archetypes, each broken and dropped offline in three
  // ways, each one skinned mesh and one animation, the house's faces on the trim sheet): kept meshopt-compressed as
  // baked (EXT_meshopt_compression: the loader carries three's MeshoptDecoder), copied as they are.
  for (const n of ['house1', 'house2', 'house3', 'houseL', 'barn', 'garage', 'shed']) for (const v of ['a', 'b', 'c']) {
    copyPacked(rows, `assets/destruction/house-collapse/archetypes/${n}/collapse_${v}.glb`, `packed/destruction/archetypes/${n}_${v}.glb`);
  }
  // The houses' staged falls (the same archetypes; tools/collapse.py with STAGED=1): by the hit's side (f, b, l, r), each
  // one skinned mesh with three clips, `damaged`, `burning` and `collapse`, each from the last one's end. Copied as
  // they are. (Their far levels, staged_<side>_far.glb, stay in assets until the game loads one: every packed file rides
  // in the one-file build, and the far levels were 11 MB gzipped of it, unseen.)
  for (const n of ['house1', 'house2', 'house3', 'houseL', 'barn', 'garage', 'shed']) for (const s of ['f', 'b', 'l', 'r']) {
    copyPacked(rows, `assets/destruction/house-collapse/archetypes/${n}/staged_${s}.glb`, `packed/destruction/archetypes/${n}_staged_${s}.glb`);
  }
  // The landmarks' staged falls (as the houses': damaged, burning, collapse, by the hit's side); their far levels stay
  // in assets, as the houses'.
  for (const n of ['andreasberg-church', 'geisa-church', 'brocken-station', 'brocken-post', 'brocken-weather', 'brocken-moschee', 'brocken-wolkenhaeuschen', 'brocken-oldtower']) {
    for (const s of ['f', 'b', 'l', 'r']) copyPacked(rows, `assets/destruction/house-collapse/landmarks/${n}/staged_${s}.glb`, `packed/destruction/landmarks/${n}_staged_${s}.glb`);
  }
  // The landmarks' own collapses (assets/destruction/house-collapse/landmarks: the Martini-Kirche, Geisa's church, the
  // Brocken's buildings), baked as the houses', copied as they are; their far levels (`_far`) stay in assets.
  for (const n of ['andreasberg-church', 'geisa-church', 'brocken-station', 'brocken-post', 'brocken-weather', 'brocken-moschee', 'brocken-wolkenhaeuschen', 'brocken-oldtower', 'brocken-newtower', 'brocken-hvamast', 'brocken-gru']) {
    for (const v of ['a', 'b', 'c']) copyPacked(rows, `assets/destruction/house-collapse/landmarks/${n}/collapse_${v}.glb`, `packed/destruction/landmarks/${n}_${v}.glb`);
  }
}

/** Packs the rubble kit, the village and garden props, and the Harz's landmarks. */
async function packKitsAndLandmarks(model: PackModel): Promise<void> {
  // The rubble kit a fallen landmark's ruin is heaped from (assets/destruction/rubble-kit: 3D Models' collapse bake's
  // rubble, a tile, wall pieces and a rafter, taken out by tools/bake/rubbleKit.mjs); drawn in the landmark's textures.
  await model('packed/destruction/rubble_kit.glb', ['assets/destruction/rubble-kit/rubble_kit.glb'], 'none', []);
  // The village props (assets/props/village): cars, the telephone box, the bus shelter, signs, a shed, each whole and wrecked.
  await model('packed/props/village_kit.glb', ['assets/props/village/village_kit.glb'], 'etc1s', ['albedo', 'normal', 'orm', 'cards'].map(m => `assets/props/village/village_${m}.png`));
  // The garden kit (assets/props/garden): fences, gates, hedges, letterboxes, the yards' clutter, each with _lod1 and _wrecked.
  await model('packed/props/garden_kit.glb', ['assets/props/garden/garden_kit.glb'], 'etc1s', ['basecolor', 'normal', 'orm', 'cards'].map(m => `assets/props/garden/garden_${m}.png`));
  // The Brocken summit of 1985 (the Harz landmark): one node a structure, one material on a 64 px palette.
  await model('packed/landmarks/brocken.glb', ['assets/landmarks/brocken-1985/brocken.glb'], 'etc1s', ['assets/landmarks/brocken-1985/brocken_albedo.png']);
  // The Martini-Kirche of Sankt Andreasberg and its bell tower (the Harz landmark for SILVER): one node a structure.
  await model('packed/landmarks/andreasberg_church.glb', ['assets/landmarks/andreasberg-church/church.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/landmarks/andreasberg-church/church_${m}.png`));
  // The Ecker dam (DAM, harz-1985): the gravity dam in its crest's frame, its wall in blocks for the breach (assets/landmarks/ecker-dam; src/render/dam/damModel.ts bends it onto the patch's crest).
  await model('packed/landmarks/ecker_dam.glb', ['assets/landmarks/ecker-dam/ecker_dam.glb'], 'uastc', ['albedo', 'normal'].map(m => `assets/landmarks/ecker-dam/concrete_${m}.png`));
}

/** Packs the enemy's vehicles, at VEHICLE_TEXELS. */
async function packVehicles(model: PackModel): Promise<void> {
  await model('packed/vehicles/t72.glb', ['assets/vehicles/t72/t72.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/t72/t72_${m}.png`), VEHICLE_TEXELS);
  // The column's anti-aircraft vehicles (the wave table's zsu234 and sa9), in the tank's format.
  await model('packed/vehicles/zsu23_4.glb', ['assets/vehicles/zsu23_4/zsu23_4.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/zsu23_4/zsu23_4_${m}.png`), VEHICLE_TEXELS);
  await model('packed/vehicles/sa9.glb', ['assets/vehicles/sa9/sa9.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/sa9/sa9_${m}.png`), VEHICLE_TEXELS);
  // The amphibians that swim ashore (chapter 2: the PT-76 and the BTR-60PB), in the tank's format.
  await model('packed/vehicles/pt76.glb', ['assets/vehicles/pt76/pt76.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/pt76/pt76_${m}.png`), VEHICLE_TEXELS);
  await model('packed/vehicles/btr60.glb', ['assets/vehicles/btr60/btr60.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/btr60/btr60_${m}.png`), VEHICLE_TEXELS);
  await model('packed/vehicles/btr80.glb', ['assets/vehicles/btr80/btr80.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/btr80/btr80_${m}.png`), VEHICLE_TEXELS);
  // The UAZ-469 (the scout, Dzikus's model adopted), in the tank's format.
  await model('packed/vehicles/uaz.glb', ['assets/vehicles/uaz/uaz.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/uaz/uaz_${m}.png`), VEHICLE_TEXELS);
  // The infantry fighting vehicle ahead of the tanks (the BMP-2, P3 of the Harz design), in the tank's format.
  await model('packed/vehicles/bmp2.glb', ['assets/vehicles/bmp2/bmp2.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/bmp2/bmp2_${m}.png`), VEHICLE_TEXELS);
}

/** Packs the props: the chimneys, the occupied house's kit, the shelf and its stands, the stopwatch, the nest,
 * the debris, the hit vignette, the farm props, the transport case and the wall-foot kit. */
async function packProps(model: PackModel): Promise<void> {
  await model('packed/houses/chimneys.glb', ['assets/houses/chimneys.glb'], 'none', []);
  // The occupied house's kit (Rendering instances each kind): one material, its one 256 atlas.
  await model('packed/props/occupied.glb', ['assets/props/occupied/occupied.glb'], 'etc1s', ['assets/props/occupied/occupied_albedo.png']);
  // The battle shelf's rail, its money and stars ends (depot units): walnut and cork from SINNON, normals UASTC.
  await model('packed/props/shelf.glb', ['assets/props/shelfrail/shelf.glb'], 'uastc', ['albedo', 'normal', 'orm'].flatMap(m => [`assets/props/shelfrail/shelf_wood_${m}.png`, `assets/props/shelfrail/shelf_cork_${m}.png`]));
  // The HUD's pocket stopwatch: real size, its one chrome scratch map at 512 (drawn about 180 px tall).
  await model('packed/props/stopwatch.glb', ['assets/props/stopwatch/stopwatch.glb'], 'etc1s', ['assets/props/stopwatch/stopwatch_orm.png'], 512);
  // The BMP-2's dismounted SAM team (the nest), its three clips for Rendering: one material, its 64 px palette.
  await model('packed/props/nest.glb', ['assets/props/nest/nest.glb'], 'etc1s', ['assets/props/nest/nest_albedo.png']);
  // The battle shelf's stands (an aircraft's and the gun's), in the depot's units: walnut and the rod's brass, maps at 512.
  await model('packed/props/stands.glb', ['assets/props/shelf/stands.glb'], 'uastc', ['assets/props/shelf/stands_orm.png', ...['albedo', 'normal', 'orm'].map(m => `assets/props/shelf/stands_wood_${m}.png`)], 512);
  // The near-miss debris's wreck parts (plate, wheel, hatch) on one 512 set; the tears' hot mask is the vertex attribute _HOT.
  await model('packed/debris/wreck.glb', ['assets/debris/wreck.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/debris/wreck_${m}.png`), 512);
  // The hit vignette beside the "!" (flak bursts, a smoke puff and its clip `hit`; the picked unit's own model goes under
  // its `mount`): no textures.
  await model('packed/props/hitvignette.glb', ['assets/props/hitvignette/hitvignette.glb'], 'none', []);
  // The farm props (assets/props/farm): bales, firewood, the ZT 300, the pasture fence, each whole and wrecked.
  await model('packed/props/farm_kit.glb', ['assets/props/farm/farm_kit.glb'], 'etc1s', ['albedo', 'normal', 'orm', 'cards'].map(m => `assets/props/farm/farm_${m}.png`));
  // The chapter screen's transport case (assets/props/zarges): olive paint at 2048 (a hero prop seen close), the
  // aluminium fittings, the runners' wood and the stencil's patch; kept once the chapter screen's code loads it.
  await model('packed/props/zarges.glb', ['assets/props/zarges/zarges.glb'], 'etc1s', ['paint', 'metal', 'wood', 'stencil'].flatMap(k => [`assets/props/zarges/zarges_${k}_albedo.png`, `assets/props/zarges/zarges_${k}_orm.png`]));
  await model('packed/wallfoot/wallfoot_kit.glb', ['assets/wallfoot/wallfoot_kit.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/wallfoot/wallfoot_${m}.png`));
  // The operations room's shell, bays and map table (P4 of the ops-room main screen, `?room=ops`: assets/room/README.md),
  // on its 2K trim sheet; its geometry meshopt-compressed (the loader carries three's MeshoptDecoder).
  await model('packed/room/ops-room.glb', ['assets/room/ops-room.glb'], 'uastc', ['albedo', 'normal', 'orm'].map(m => `assets/room/ops-room_${m}.png`));
  gltf('meshopt', 'packed/room/ops-room.glb', 'packed/room/ops-room.meshopt.glb', '--level', 'medium');
  renameSync('packed/room/ops-room.meshopt.glb', 'packed/room/ops-room.glb');
  // The ops room's props (P5: screens, boards, chairs, phones, bins, railing, plates; the York round's cabinets,
  // clipboards, troughs and see-through map), on their 2K atlas and the map's own texture.
  await model('packed/room/ops-props.glb', ['assets/room/ops-props.glb'], 'uastc', [...['albedo', 'normal', 'orm'].map(m => `assets/room/ops-props_${m}.png`), 'assets/room/york-map.png']);
  gltf('meshopt', 'packed/room/ops-props.glb', 'packed/room/ops-props.meshopt.glb', '--level', 'medium');
  renameSync('packed/room/ops-props.meshopt.glb', 'packed/room/ops-props.glb');
}

/** Packs the player's placed units (the M1, the M3 Bradley, the batteries' pieces and their damage masks, the prepared
 * position) and the roster's aircraft with their damage masks. */
async function packPlayerUnits(model: PackModel, rows: Row[]): Promise<void> {
  // The player's placed vehicles (the M1, the M3 Bradley) and the prepared position they fill, in the tank's format
  // (3D MODELS' lines, 2026-11-26).
  await model('packed/vehicles/m1.glb', ['assets/vehicles/m1/m1.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/m1/m1_${m}.png`), VEHICLE_TEXELS);
  await model('packed/vehicles/m3.glb', ['assets/vehicles/m3/m3.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/m3/m3_${m}.png`), VEHICLE_TEXELS);
  // The heavy battery's piece, the M110 (the cards' portrait), in the tank's format.
  await model('packed/vehicles/m110.glb', ['assets/vehicles/m110/m110.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/m110/m110_${m}.png`), VEHICLE_TEXELS);
  // The light battery's piece, the M102 (the cards' portrait), in the tank's format.
  await model('packed/vehicles/m102.glb', ['assets/vehicles/m102/m102.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/vehicles/m102/m102_${m}.png`), VEHICLE_TEXELS);
  // The batteries' damage masks, the aircraft's rule (assets/vehicles/tools/damage_mask.py): the shelf's scorched guns.
  for (const id of ['m110', 'm102']) packImageRow(rows, `assets/vehicles/${id}/${id}_damage.png`, `packed/vehicles/${id}_damage.ktx2`, 'data');
  // The tanks' damage masks: soot, scorch and holes on the hurt and the wrecks in battle (src/render/units/lookUnits.ts).
  for (const id of ['t72', 'm1']) packImageRow(rows, `assets/vehicles/${id}/${id}_damage.png`, `packed/vehicles/${id}_damage.ktx2`, 'data');
  await model('packed/positions/position.glb', ['assets/positions/prepared/position.glb'], 'etc1s', ['albedo', 'normal', 'orm'].map(m => `assets/positions/prepared/position_${m}.png`), VEHICLE_TEXELS);
  // The roster's aircraft, in the A-10's format, each with its damage mask (HOG adopted from KOG_THORNS' since 2026-11-30); the
  // look draws each type by its own (src/render/units/lookAircraft.ts); the Cobra with its rotor disc's image too.
  for (const id of ['a10', 'f16', 'f111', 'f4g', 'b52', 'ah1']) {
    await model(`packed/aircraft/${id}.glb`, [`assets/aircraft/${id}/${id}.glb`], 'etc1s', ['albedo', 'normal', 'orm', ...(id === 'ah1' ? ['disc'] : [])].map(m => `assets/aircraft/${id}/${id}_${m}.png`), VEHICLE_TEXELS);
    packImageRow(rows, `assets/aircraft/${id}/${id}_damage.png`, `packed/aircraft/${id}_damage.ktx2`, 'data');
  }
}

/** Packs the loose textures: the houses' trim sheet, the map room's concrete and far tables' pictures, the explosions'
 * sheets. */
function packTextures(rows: Row[]): void {
  for (const [name, kind] of [['albedo', 'colour'], ['normal', 'normal'], ['orm', 'data'], ['weather', 'data']] as const) packImageRow(rows, `assets/houses/trim_${name}.png`, `packed/houses/trim_${name}.ktx2`, kind);
  // The map room's concrete (the chapter screen: src/ui/table/room.ts), floor and walls.
  for (const surface of ['floor', 'wall']) for (const [name, kind] of [['albedo', 'colour'], ['normal', 'normal'], ['orm', 'data']] as const) {
    packImageRow(rows, `assets/room/${surface}_${name}.png`, `packed/room/${surface}_${name}.ktx2`, kind);
  }
  // The map room's far tables' pictures (tools/bake/relief.mjs: each area's look world from above), and their boxes.
  for (const name of existsSync('assets/relief') ? readdirSync('assets/relief').filter(f => f.endsWith('.png')) : []) {
    const area = name.slice(0, -4), from = `assets/relief/${name}`, out = `packed/relief/${area}.ktx2`;
    packImage(from, out, 'colour');
    copyFileSync(`assets/relief/${area}.json`, `packed/relief/${area}.json`);
    rows.push({ out, from: [from], before: size(from), after: size(out) });
  }
  // The explosions' baked sheets (tools/fxBench.mjs bake: fireball, smoke puff, looping flame; src/render/units/blast).
  for (const name of ['fire', 'smoke', 'flame']) packImageRow(rows, `assets/fx/${name}.png`, `packed/fx/${name}.ktx2`, 'sheet');
}

/** Everything the look pages draw, packed into packed/: the files, their sources' sizes and theirs. */
export async function packAll(): Promise<Row[]> {
  // (Stopped at once, before anything is written, if toktx is missing: gltf-transform's own error says only that a
  // command failed.)
  if (!toktxDir()) throw new Error(NO_TOKTX);
  const rows: Row[] = [], model = modelPacker(rows);
  await packScenery(model);
  copyCollapses(rows);
  await packKitsAndLandmarks(model);
  await packVehicles(model);
  await packProps(model);
  // The ops room's baked bounce (P6: tools/bake/roomBake.py), an 8-bit lightmap read as data, copied as it is.
  copyPacked(rows, 'assets/room/ops-room-bounce.png', 'packed/room/ops-room-bounce.png');
  copyPacked(rows, 'assets/room/ops-room-bounce-table.png', 'packed/room/ops-room-bounce-table.png');
  await packPlayerUnits(model, rows);
  packTextures(rows);
  // Only what the game loads stays (the lead, 2026-12-02: every packed file rides in the one-file build, seen or not):
  // a file no code names (tools/packedNames.mjs) is taken out again, and is packed as soon as a loader names it.
  const unloaded = new Set<string>(unloadedHere(rows.map(r => r.out)));
  for (const out of unloaded) { rmSync(out, { force: true }); console.log(`${out}: not packed, no code loads it`); }
  rows.splice(0, rows.length, ...rows.filter(r => !unloaded.has(r.out)));
  writeFileSync('packed/sizes.json', JSON.stringify(rows, null, 1));
  return rows;
}

if (import.meta.main) {
  const rows = await packAll(), mb = (b: number) => (b / 2 ** 20).toFixed(2);
  for (const r of rows) console.log(`${r.out}: ${mb(r.before)} MB -> ${mb(r.after)} MB`);
  const before = rows.reduce((s, r) => s + r.before, 0), after = rows.reduce((s, r) => s + r.after, 0);
  console.log(`all: ${mb(before)} MB -> ${mb(after)} MB`);
}
