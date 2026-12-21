/**
 * The whole area's trees drawn (the full-area stress measure after step 4b), by distance from the camera in bands,
 * each chunk (areaForest.ts) culled against the view:
 *
 * - near (within NEAR m): the trees' near level, casting shadows;
 * - middle (to MIDDLE m, or farther while a tree stands at least SHADOW_PX tall on the screen): the middle level,
 *   casting shadows; then (to MIDDLE_FAR m, or while a tree stands at least SOLID_PX tall) without (their shadows are
 *   below a pixel there, and every cascade would draw them again);
 * - stand-ins (to STAND_IN m): one quad per tree turned full to the camera about its crown's middle, drawn with
 *   pictures of the tree's near level's colours from five elevations rendered once at the start (an impostor; the two
 *   either side of the camera's elevation blended, standInFrames.ts), lit as the trees are (the sun,
 *   the sky, the shadows it falls in, the light through the leaves) with its tree's own normals, and casting its
 *   tree's outline turned to the sun;
 * - beyond: the canopy hull (canopyHull.ts), not trees at all.
 *
 * The lists are rebuilt when the camera has moved RECHOOSE m or turned. The materials are the patch's trees' (wind,
 * the light through the leaves: treeStands.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, clamp, cross, float, instancedBufferAttribute, max, mix, normalize, normalViewGeometry, positionLocal, positionWorld, round, step, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { sharedGeometry } from '../disposeScene';
import { BATTLE_LOOK, paintTree } from '../core/battleLook';
import type { AreaTrees } from './areaForest';
import { slopeShadeAt } from './slopeShade';
import { SUN } from '../core/sun';
import { charred, kept, scorchAt } from './scorch';
import { sweptAt, sweptKept } from './swept';
import { standInAgreement } from './standInCheck';
import { extentNode, frameCamera, FRAMES, framesNode, PADDED } from './standInFrames';
import { loadTree, THROUGH, type TreeFile } from './treeStands';
import { set4, uploadUsed } from '../uploadUsed';
import type { HeightFn } from '../types';

/** The bands' outer distances, m. */
// The bands the full-area measure chose (its first run, 140 / 1000 / 1600 / 4000 m, took 17.6 and 24.3 ms over the
// densest wood; these, 6.5 and 2.8 ms).
export const BANDS = { near: band('near', 100), middle: band('middle', 400), middleFar: band('middleFar', 800), standIn: band('standIn', 3000) };
/** A band's distance from the page's URL (?middle=600...: the measure's switches), else `fallback`. */
function band(name: string, fallback: number): number {
  const v = Number(new URLSearchParams(globalThis.location?.search ?? '').get(name));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
/** How far the stand-ins reach for each metre of the camera's height over the ground. */
const STAND_PER_ALT = band('standPerAlt', 5);
/** The middle bands by a tree's size on the screen (in the strike video game; the owner's go for G1, 2026-12-04): a tree
 * stays in three dimensions, casting, while it stands at least SHADOW_PX tall, CSS px (about 86 px is a tree at the
 * middle band's 400 m in the battle's 35° view, 1,080 px high), and in three dimensions without its shadow while at
 * least SOLID_PX tall; smaller, it is a stand-in, whose 256 px picture still holds more than it shows. SOLID_PX is
 * SHADOW_PX: three-dimensional trees without their shadow stood lighter than the casting stand-ins round them, in
 * square patches along the chunks' edges (the owner's shot of the DAM wave, 2026-12-04). (They grew with
 * the camera's height before, 2.5 and 3.5 times it: from the battle camera, 1,250 m up, every tree in view, 1.2 to 3 km
 * away and 12 to 28 px tall, was drawn whole and cast into every cascade, 4.9 ms of the GPU's 16 at 4K, Rendering
 * measured.) TREE_HEIGHT is a grown tree's, m. */
const SHADOW_PX = band('treeShadowPx', 80), SOLID_PX = band('treeSolidPx', 80), TREE_HEIGHT = 20;
/** The distance, m, at which a grown tree stands `px` CSS px tall in a view `fovDeg` degrees high and `viewH` CSS px
 * high. */
export function treeDistanceFor(px: number, fovDeg: number, viewH: number): number {
  return (TREE_HEIGHT * viewH) / (2 * Math.tan((fovDeg * Math.PI) / 360) * px);
}
/** The most trees a band draws in one view: what the full-area measure's worst views cost within about 7 ms. */
const BUDGET = { near: 4000, middle: band('middleBudget', 5000), middleFar: band('farBudget', 8000), standIn: band('standInBudget', 100000) };
/** How far the camera moves, or how far its view turns (radians), before the lists are rebuilt. */
const RECHOOSE = 8, RETURN = 0.05;
/** Whether the stand-ins cast their trees' shadows. */
const SHADOWED_STAND_INS = band('standInShadows', 1) > 0.5;
/** The stand-in's picture, px, and its colours' scale: the trees' own ×1.3, matched to the 3D trees' tone in the DAM
 * wave at the same tick (a quad shows less of its crown's sunlit side, and none of the light through it). */
const PICTURE = 256, STAND_IN_LIGHT = band('standInLight', 1.3);
/** The height, as a share of the tree's, below which a stand-in reads its shadows as at that height. */
const CROWN_LIFT = band('crownLift', 0.9);

/** How many trees each band drew at the last rebuild, and in all. */
interface ForestStats { near: number; middle: number; middleFar: number; standIn: number; total: number; chunks: number }

/** The forest: what to add to the scene, `update` (the lists for the camera), and the counts. */
export interface Forest { group: THREE.Group; update(camera: THREE.PerspectiveCamera): void; stats: ForestStats; bands: { near: number; middle: number; middleFar: number; standIn: number };
  /** The picture's settings (src/render/core/quality.ts): the share of each band's budget drawn as trees (the rest
   * left to the next band and the hull), and whether the stand-ins cast shadows. */
  setQuality(q: { budget: number; standInShadows: boolean; standInsOnly?: boolean }): void;
  /** Each variant's stand-in against its tree, as drawn and turned over (standInCheck.ts: the check's). */
  standInsUpright(): Promise<{ upright: number; flipped: number }[]> }

/** A band's meshes for one variant: one instanced mesh per part (bark, leaves), grown as needed. */
class BandMeshes {
  meshes: THREE.InstancedMesh[] = [];
  constructor(private readonly group: THREE.Group, private readonly parts: TreeFile['near'], private readonly shadows: boolean, private capacity = 1024) { this.make(); }
  /** The meshes made for the capacity. */
  private make(): void {
    // (Each mesh on a geometry of its own, freed with it: its instance buffers go too, disposeScene.ts sharedGeometry.)
    for (const m of this.meshes) { this.group.remove(m); m.dispose(); m.geometry.dispose(); }
    this.meshes = this.parts.map(p => {
      const mesh = new THREE.InstancedMesh(sharedGeometry(p.geometry), p.material, this.capacity);
      mesh.frustumCulled = false;
      mesh.castShadow = this.shadows;
      mesh.receiveShadow = true;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    });
  }
  /** The band's trees set from `matrices` (16 floats each, `n` of them). */
  set(matrices: Float32Array, n: number): void {
    if (n > this.capacity) { this.capacity = Math.ceil(n * 1.5); this.make(); }
    for (const m of this.meshes) {
      (m.instanceMatrix.array as Float32Array).set(matrices.subarray(0, 16 * n));
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, 16 * n);
    }
  }
}

/** A stand-in's pictures (its tree's colours and normals, from FRAMES elevations, standInFrames.ts, stacked in one
 * texture, the level frame's rows first) and its tree's height and width, m. */
interface StandInPicture { map: THREE.Texture; normals: THREE.Texture; height: number; width: number }

/** A part of a tree's near level as its colours alone, unlit (the leaves' and the bark's as treeStands.ts colours
 * them, without the slope's light or a blast's char, which the stand-in adds where it stands). */
function coloursOf(m: THREE.Material): THREE.MeshBasicNodeMaterial {
  const src = m as THREE.MeshStandardMaterial, out = new THREE.MeshBasicNodeMaterial({ alphaTest: src.alphaTest, side: src.side });
  if (!src.map) { out.color.copy(src.color); return out; }
  const px = texture(src.map, uv());
  if (src.alphaTest > 0) {
    const depth = attribute<'vec4'>('_crown', 'vec4').w;
    out.colorNode = BATTLE_LOOK === 'painted' ? paintTree(px.rgb).mul(mix(float(1), float(0.7), depth)) : px.rgb.mul(mix(float(1), float(0.55), depth));
    out.opacityNode = px.a;
  } else out.colorNode = px.rgb.mul(vec3(src.color.r, src.color.g, src.color.b));
  return out;
}

/** A part of a tree's near level as its normals (its picture camera's axes, 0 to 1: across, up and toward it), in its
 * outline: the crown's ellipsoid's on the leaves (treeStands.ts), so a stand-in's crown takes the light as the tree's
 * does. */
function normalsOf(m: THREE.Material): THREE.MeshBasicNodeMaterial {
  const src = m as THREE.MeshStandardMaterial, out = new THREE.MeshBasicNodeMaterial({ alphaTest: src.alphaTest, side: src.side });
  out.colorNode = normalViewGeometry.mul(0.5).add(0.5);
  if (src.map && src.alphaTest > 0) out.opacityNode = texture(src.map, uv()).a;
  return out;
}

/** Pictures of a tree's near level from FRAMES elevations, its colours and outline (unlit: the stand-in is lit where
 * it stands), rendered once: the stand-ins' textures, and the tree's height and width, m. */
async function picture(renderer: THREE.WebGPURenderer, f: TreeFile): Promise<StandInPicture> {
  const scene = new THREE.Scene(), box = new THREE.Box3(), made: THREE.Material[] = [], meshes: THREE.Mesh[] = [];
  for (const p of f.near) { const material = coloursOf(p.material), m = new THREE.Mesh(p.geometry, material); made.push(material); meshes.push(m); scene.add(m); box.expandByObject(m); }
  const height = box.max.y, width = 2 * Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
  // (Mipmapped: unfiltered, a far stand-in's few pixels each picked one texel of the picture, its sunlit tops
  // sparkling as pale wisps in the haze.)
  const target = () => new THREE.RenderTarget(PICTURE, PICTURE * FRAMES, { samples: 4, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const rt = target(), rtNormals = target();
  rt.texture.name = 'forestPicture'; rtNormals.texture.name = 'forestNormals';
  // (The renderer put back as it was found: it is the page's, and another screen may be drawing with it.)
  const tone = renderer.toneMapping, was = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), autoClear = renderer.autoClear;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  const cameras = Array.from({ length: FRAMES }, (_, k) => frameCamera(k, height, width));
  // Each frame into its own rows of the one texture (the whole texture cleared once, before the first).
  const frames = async (into: THREE.RenderTarget) => {
    renderer.setRenderTarget(into);
    renderer.clear();
    renderer.autoClear = false;
    for (const [k, camera] of cameras.entries()) {
      into.viewport.set(0, k * PICTURE, PICTURE, PICTURE);
      await renderer.renderAsync(scene, camera);
    }
    into.viewport.set(0, 0, PICTURE, PICTURE * FRAMES);
    renderer.autoClear = autoClear;
  };
  await frames(rt);
  // (Its normals the same way, from the same cameras.)
  meshes.forEach((m, k) => { const material = normalsOf(f.near[k]!.material); made.push(material); m.material = material; });
  await frames(rtNormals);
  renderer.setRenderTarget(was);
  renderer.setClearColor(clear, alpha);
  renderer.toneMapping = tone;
  for (const m of made) m.dispose();
  return { map: rt.texture, normals: rtNormals.texture, height, width };
}

/** The direction toward the sun, three's axes (as slopeShade.ts takes it). */
function sunDirection(): THREE.Vector3 {
  const el = (SUN.el * Math.PI) / 180, az = (SUN.az * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

/** The stand-ins of one variant: a quad per tree (its foot and scale an instance attribute), turned to the camera. */
function standIns(group: THREE.Group, pic: StandInPicture, capacity: number): { mesh: THREE.InstancedMesh; foot: THREE.InstancedBufferAttribute } {
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const foot = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  foot.setUsage(THREE.DynamicDrawUsage);
  const at = instancedBufferAttribute(foot) as unknown as THREE.Node<'vec4'>, centre = at.xyz, s = at.w;
  // Turned full to the camera, about the crown's middle (in the strike video game, G1: turned only about its upright,
  // a stand-in seen from the battle camera's 50° stood foreshortened to two thirds, and the woods drawn with them
  // thinned to show the ground between the trees). Level, it stands as it did. Its up is the world's up as the camera
  // sees it, never the camera's own (standInFrames.ts quadAxes).
  const mid = centre.add(vec3(0, s.mul(pic.height * 0.5), 0)), toCamera = cameraPosition.sub(mid);
  const right = normalize(vec3(toCamera.z, float(0), toCamera.x.negate())), upward = cross(normalize(toCamera), right);
  // It shows its tree as seen from the camera's elevation (in the strike video game; the owner, 2026-12-21: with one
  // picture from the side, a far tree seen from above lay on the ground at its whole height, its trunk pointing away
  // from the spot under the camera, and swung as the camera tilted): the two pictured elevations either side of it,
  // blended (standInFrames.ts). The frames and the quad's height are chosen per tree in the vertex stage and handed on
  // whole, so the fragment reads the very frames the quad was sized for.
  const frame = framesNode(normalize(toCamera));
  const tall = max(extentNode(frame.lower, pic.height, pic.width), extentNode(frame.lower.add(1), pic.height, pic.width));
  type F = THREE.Node<'float'>;
  const vLower = varying(frame.lower, 'vStandLower') as unknown as F, vShare = varying(frame.t, 'vStandShare') as unknown as F, vTall = varying(tall, 'vStandTall') as unknown as F;
  // Lit as the trees are (in the strike video game, G1: unlit, the far woods stood paler and flatter than the trees
  // beside them, without the shadows they fall in): the picture holds the colours, the day lights them.
  const material = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.5, roughness: 1, metalness: 0 });
  const local = positionLocal;
  material.positionNode = mid.add(right.mul(local.x.mul(pic.width * PADDED).mul(s))).add(upward.mul(local.y.sub(0.5).mul(tall).mul(s)));
  // (The pictures are a render target, whose first row is its top; the quad's v runs up from its foot: sampled at v as
  // it stood, every stand-in was drawn upside down, its trunk in the air and its crown on the ground, the owner's
  // laptop's shot on the lowest rung, 2026-12-01. standInCheck.ts holds it upright.)
  // (The lower frame rounded: an integer through a varying is rounded before it picks anything, rendering.md.)
  const lower = round(vLower), above = uv().y.sub(0.5).mul(vTall);
  const frameUv = (k: THREE.Node<'float'>) => {
    const v = above.div(extentNode(k, pic.height, pic.width)).add(0.5);
    return { at: vec2(uv().x, k.add(1).sub(clamp(v, 0, 1)).div(FRAMES)), inside: step(0, v).mul(step(v, 1)) };
  };
  const f0 = frameUv(lower), f1 = frameUv(lower.add(1));
  const px0 = texture(pic.map, f0.at), px1 = texture(pic.map, f1.at);
  const px = mix(vec4(px0.rgb, px0.a.mul(f0.inside)), vec4(px1.rgb, px1.a.mul(f1.inside)), vShare);
  // (Lit by the slope it stands on: slopeShade.ts.)
  // (Charred near a blast in the woods, thinned as its needles go: scorch.ts.)
  const burnt = scorchAt(centre.x, centre.z.negate());
  const colours = px.rgb.mul(STAND_IN_LIGHT);
  // (A colour with its alpha: three's shadow pass reads the colour's alpha.)
  material.colorNode = vec4(charred(colours.mul(slopeShadeAt(centre.x, centre.z.negate())), burnt), 1);
  // Its tree's own normals, from the picture of them (the crowns' ellipsoids, treeStands.ts): the picture's across, up
  // and toward its camera are the quad's right, up and toward this camera.
  const n = normalize(mix(texture(pic.normals, f0.at).xyz, texture(pic.normals, f1.at).xyz, vShare).mul(2).sub(1));
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(right.mul(n.x).add(upward.mul(n.y)).add(normalize(toCamera).mul(n.z)), 0)).xyz);
  // (The light through the leaves, none in the painted look nor through a charred crown: treeStands.ts.)
  material.emissiveNode = BATTLE_LOOK === 'painted' ? vec3(0) : colours.mul(THROUGH).mul(float(1).sub(burnt));
  // (Torn away where the flood sweeps the woods: swept.ts.)
  const keptHere = sweptKept(vec3(centre.x, centre.y.add(uv().y.mul(pic.height).mul(s)), centre.z), sweptAt(centre.x, centre.z.negate())).mul(kept(vec3(centre.x.add(uv().x.mul(pic.width).mul(s)), centre.y.add(uv().y.mul(pic.height).mul(s)), centre.z), burnt));
  const left = px.a.mul(keptHere);
  material.opacityNode = left;
  // Its shadow (in the strike video game, G1: the stand-ins cast nothing that showed, and the far woods lost the shadows
  // their trees throw down a slope): in the shadow's pass three reads neither the opacity nor, dependably, the camera
  // the quad turns to, so the quad stands upright turned to the sun, and the tree's outline cuts it.
  const sun = sunDirection();
  const sunSide = normalize(vec3(float(sun.z), float(0), float(-sun.x)));
  material.castShadowPositionNode = centre.add(sunSide.mul(local.x.mul(pic.width).mul(s))).add(vec3(0, local.y.mul(pic.height).mul(s), 0));
  // (Its outline there the level frame's, its tree from the side, across the quad's whole height and width.)
  const sideAt = vec2(uv().x.sub(0.5).div(PADDED).add(0.5), float(1).sub(uv().y.sub(0.5).div(PADDED).add(0.5)).div(FRAMES));
  material.maskShadowNode = texture(pic.map, sideAt).a.mul(keptHere).greaterThan(0.5);
  // (Both its faces: three draws a one-sided material's other face into the shadow's map, and the quad, turned to the
  // sun, showed it only its front: no stand-in ever cast.)
  material.shadowSide = THREE.DoubleSide;
  // The shadows it falls in read at its crown's height at least (seen from above, a quad of the tree's side shows its
  // lower half too, down among its neighbours' shadows, where a tree in three dimensions shows its crown's top).
  const crownFoot = centre.y.add(s.mul(pic.height * CROWN_LIFT));
  material.receivedShadowPositionNode = vec3(positionWorld.x, max(positionWorld.y, crownFoot), positionWorld.z);
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.receiveShadow = true;
  // A stand-in casts its tree's shadow: in the shadow's pass the quad turns to that pass's camera, the sun's, so its
  // shadow is the tree's outline seen from the sun (two triangles a tree).
  mesh.castShadow = SHADOWED_STAND_INS;
  group.add(mesh);
  return { mesh, foot };
}

/** The forest of `t` drawn with the tree files at `urls` (the module comment). */
export async function createForest(renderer: THREE.WebGPURenderer, t: AreaTrees, urls: readonly string[], groundAt: HeightFn): Promise<Forest> {
  const files = await Promise.all(urls.map(loadTree)), group = new THREE.Group();
  const near = files.map(f => new BandMeshes(group, f.near, true, 2048));
  // (The middle bands start at a quarter of their old size and grow when they must (BandMeshes.set): three sends a
  // band's whole instance buffer each time the woods are chosen again, so its size, not its use, is what each choice
  // costs; at 16,384 trees a mesh the dive's choices queued a megabyte a mesh.)
  const middle = files.map(f => new BandMeshes(group, f.middle, true, 4096));
  const middleFar = files.map(f => new BandMeshes(group, f.middle, false, 4096));
  const pics: StandInPicture[] = [];
  for (const f of files) pics.push(await picture(renderer, f));
  let standCap = 65536;
  let stand = pics.map(p => standIns(group, p, standCap));
  const stats: ForestStats = { near: 0, middle: 0, middleFar: 0, standIn: 0, total: t.trees.length / 6, chunks: 0 };
  // Scratch lists per variant and band (matrices; the stand-ins' foot and scale).
  const V = files.length, mats = { near: [] as Float32Array[], middle: [] as Float32Array[], middleFar: [] as Float32Array[] };
  const counts = { near: new Uint32Array(V), middle: new Uint32Array(V), middleFar: new Uint32Array(V), standIn: new Uint32Array(V) };
  const feet = files.map(() => new Float32Array(standCap * 4));
  const grow = (a: Float32Array, need: number) => { if (a.length >= need) return a; const b = new Float32Array(Math.ceil(need * 1.5)); b.set(a); return b; };
  for (let v = 0; v < V; v++) { mats.near.push(new Float32Array(16 * 2048)); mats.middle.push(new Float32Array(16 * 16384)); mats.middleFar.push(new Float32Array(16 * 16384)); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const seen: { c: number; d: number }[] = [];
  const frustum = new THREE.Frustum(), sphere = new THREE.Sphere(), last = new THREE.Vector3(Infinity, 0, 0), lastDir = new THREE.Vector3(), dir = new THREE.Vector3();
  let lastFov = 0;
  // The bands this frame: the measure's, widened while the trees there still stand large on the screen (a narrower view
  // sees them larger: they keep their level and their shadows), the stand-ins with the camera's height.
  const b = { near: 0, middle: 0, middleFar: 0, standIn: 0 };
  let budgetShare = 1, standInsOnly = false;
  const update = (camera: THREE.PerspectiveCamera) => {
    camera.getWorldDirection(dir);
    // (The move and the turn that choose again grow with the camera's height: its bands are as wide, and from the
    // table's or the dive's kilometres up a few metres moved every frame chose all the woods again each frame, 20 ms.)
    const high = Math.max(1, (camera.position.y - groundAt(camera.position.x, -camera.position.z)) / 250);
    if (camera.position.distanceTo(last) < RECHOOSE * high && dir.angleTo(lastDir) < RETURN * Math.min(high, 4) && camera.fov === lastFov) return;
    last.copy(camera.position);
    lastDir.copy(dir);
    lastFov = camera.fov;
    const alt = Math.max(0, camera.position.y - groundAt(camera.position.x, -camera.position.z));
    const viewH = renderer.domElement.clientHeight || globalThis.innerHeight || 1080;
    Object.assign(b, { near: BANDS.near, middle: Math.max(BANDS.middle, treeDistanceFor(SHADOW_PX, camera.fov, viewH)), middleFar: Math.max(BANDS.middleFar, treeDistanceFor(SOLID_PX, camera.fov, viewH)), standIn: Math.max(BANDS.standIn, alt * STAND_PER_ALT) });
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const c of Object.values(counts)) c.fill(0);
    const ce = camera.position.x, cn = -camera.position.z, { box, chunk, nx, ny, start, trees } = t;
    const reach = Math.ceil(Math.sqrt(Math.max(0, b.standIn ** 2 - alt ** 2)) / chunk) + 1;
    const ci = Math.floor((ce - box.x0) / chunk), cj = Math.floor((cn - box.y0) / chunk);
    // The chunks in view, nearest first; each takes the nearest band its distance allows that still has room in its
    // budget (BUDGET: no view, however much wood it holds, draws more than these), so the trees nearest the camera keep
    // their level and their shadows, and the farthest go to the stand-ins, then to the hull.
    seen.length = 0;
    for (let j = Math.max(0, cj - reach); j <= Math.min(ny - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(nx - 1, ci + reach); i++) {
      const c = j * nx + i, k0 = start[c]!, k1 = start[c + 1]!;
      if (k0 === k1) continue;
      // The distance in three dimensions (a camera high over the ground is far from all of it).
      const x = box.x0 + (i + 0.5) * chunk, y = box.y0 + (j + 0.5) * chunk;
      const d = Math.hypot(x - ce, y - cn, trees[6 * k0 + 2]! - camera.position.y) - chunk * 0.71;
      if (d > b.standIn) continue;
      // The chunk's sphere at its trees' height, grown by a tree's shadow (the trees just outside the view cast into it).
      sphere.center.set(x, trees[6 * k0 + 2]! + 12, -y);
      sphere.radius = chunk * 0.71 + 60;
      if (frustum.intersectsSphere(sphere)) seen.push({ c, d });
    }
    seen.sort((p, q2) => p.d - q2.d);
    stats.chunks = seen.length;
    const used = { near: 0, middle: 0, middleFar: 0, standIn: 0 };
    let reached = 0;
    for (const { c, d } of seen) {
      const k0 = start[c]!, k1 = start[c + 1]!, n = k1 - k0;
      const fits = (name: keyof typeof used, limit: number) => d < limit && used[name] + n <= BUDGET[name] * budgetShare;
      // (Stand-ins only, the lowest rung: every chunk in reach a quad a tree, none in three dimensions.)
      const band = standInsOnly ? (fits('standIn', b.standIn) ? 'standIn' : null) : fits('near', b.near) ? 'near' : fits('middle', b.middle) ? 'middle' : fits('middleFar', b.middleFar) ? 'middleFar' : fits('standIn', b.standIn) ? 'standIn' : null;
      if (!band) break;
      used[band] += n;
      reached = d + chunk * 0.71;
      for (let k = k0; k < k1; k++) {
        const v = trees[6 * k + 5]!, s = trees[6 * k + 3]!;
        if (band === 'standIn') {
          const i = counts.standIn[v]!++;
          if (4 * (i + 1) > feet[v]!.length) feet[v] = grow(feet[v]!, 4 * (i + 1));
          set4(feet[v]!, 4 * i, trees[6 * k]!, trees[6 * k + 2]!, -trees[6 * k + 1]!, s);
          continue;
        }
        const i = counts[band][v]!++;
        mats[band][v] = grow(mats[band][v]!, 16 * (i + 1));
        m.compose(pos.set(trees[6 * k]!, trees[6 * k + 2]!, -trees[6 * k + 1]!), q.setFromAxisAngle(up, trees[6 * k + 4]!), scl.set(s, s, s)).toArray(mats[band][v]!, 16 * i);
      }
    }
    // The hull starts where the trees stopped.
    b.standIn = Math.max(reached, 200);
    for (let v = 0; v < V; v++) {
      near[v]!.set(mats.near[v]!, counts.near[v]!);
      middle[v]!.set(mats.middle[v]!, counts.middle[v]!);
      middleFar[v]!.set(mats.middleFar[v]!, counts.middleFar[v]!);
    }
    const need = Math.max(...counts.standIn);
    if (need > standCap) {
      for (const st of stand) { group.remove(st.mesh); st.mesh.dispose(); st.mesh.geometry.dispose(); (st.mesh.material as THREE.Material).dispose(); }
      standCap = Math.ceil(need * 1.5);
      stand = pics.map(p => standIns(group, p, standCap));
    }
    stand.forEach((st, v) => {
      (st.foot.array as Float32Array).set(feet[v]!.subarray(0, 4 * counts.standIn[v]!));
      uploadUsed(st.foot, counts.standIn[v]!);
      st.mesh.count = counts.standIn[v]!;
    });
    const sum = (a: Uint32Array) => a.reduce((p, c) => p + c, 0);
    Object.assign(stats, { near: sum(counts.near), middle: sum(counts.middle), middleFar: sum(counts.middleFar), standIn: sum(counts.standIn) });
  };
  const setQuality = (q: { budget: number; standInShadows: boolean; standInsOnly?: boolean }) => {
    budgetShare = q.budget;
    standInsOnly = !!q.standInsOnly;
    for (const st of stand) st.mesh.castShadow = q.standInShadows && SHADOWED_STAND_INS;
    // (The lists made again at the next update, with the new budgets.)
    last.set(Infinity, 0, 0);
  };
  const standInsUpright = async () => {
    const out: { upright: number; flipped: number }[] = [];
    for (const [v, pic] of pics.entries()) {
      const one = standIns(new THREE.Group(), pic, 1);
      set4(one.foot.array as Float32Array, 0, 0, 0, 0, 1);
      one.foot.needsUpdate = true;
      one.mesh.count = 1;
      out.push(await standInAgreement(renderer, files[v]!, one.mesh, pic));
      one.mesh.dispose(); one.mesh.geometry.dispose(); (one.mesh.material as THREE.Material).dispose();
    }
    return out;
  };
  return { group, update, stats, bands: b, setQuality, standInsUpright };
}
