/**
 * The whole area's trees drawn (the full-area stress measure after step 4b), by distance from the camera in bands,
 * each chunk (areaForest.ts) culled against the view:
 *
 * - near (within NEAR m): the trees' near level, casting shadows;
 * - middle (to MIDDLE m): the middle level, casting shadows; then to MIDDLE_FAR without (their shadows are below a
 *   pixel there, and every cascade would draw them again);
 * - stand-ins (to STAND_IN m): one quad per tree turned to the camera about its upright, drawn with a picture of the
 *   tree's near level rendered once at the start (an impostor), lit from above as a crown is;
 * - beyond: the canopy hull (canopyHull.ts), not trees at all.
 *
 * The lists are rebuilt when the camera has moved RECHOOSE m or turned. The materials are the patch's trees' (wind,
 * the light through the leaves: treeStands.ts).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { cameraPosition, float, instancedBufferAttribute, normalize, positionLocal, texture, uv, vec3 } from 'three/tsl';
import { sharedGeometry } from '../disposeScene';
import { BATTLE_LOOK, paintTree } from '../look/battleLook';
import type { AreaTrees } from './areaForest';
import { slopeShadeAt } from './slopeShade';
import { charred, kept, scorchAt } from './scorch';
import { standInAgreement } from './standInCheck';
import { loadTree, type TreeFile } from './treeStands';
import { set4, uploadUsed } from '../uploadUsed';

/** The bands' outer distances, m. */
// The bands the full-area measure chose (its first run, 140 / 1000 / 1600 / 4000 m, took 17.6 and 24.3 ms over the
// densest wood; these, 6.5 and 2.8 ms).
export const BANDS = { near: band('near', 100), middle: band('middle', 400), middleFar: band('middleFar', 800), standIn: band('standIn', 3000) };
/** A band's distance from the page's URL (?middle=600...: the measure's switches), else `fallback`. */
function band(name: string, fallback: number): number {
  const v = Number(new URLSearchParams(globalThis.location?.search ?? '').get(name));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
/** How far the bands reach for each metre of the camera's height over the ground (middle with shadows, middle
 * without, stand-ins). */
const MIDDLE_PER_ALT = band('middlePerAlt', 2.5), FAR_PER_ALT = band('farPerAlt', 3.5), STAND_PER_ALT = band('standPerAlt', 5);
/** The most trees a band draws in one view: what the full-area measure's worst views cost within about 7 ms. */
const BUDGET = { near: 4000, middle: band('middleBudget', 5000), middleFar: band('farBudget', 8000), standIn: band('standInBudget', 100000) };
/** How far the camera moves, or how far its view turns (radians), before the lists are rebuilt. */
const RECHOOSE = 8, RETURN = 0.05;
/** The stand-in's picture, px, and the light it is drawn with (the day's on a middle tree, on average). */
const SHADOWED_STAND_INS = band('standInShadows', 1) > 0.5;
const PICTURE = 256, STAND_IN_LIGHT = band('standInLight', 1), CROWN = 0.045;

/** How many trees each band drew at the last rebuild, and in all. */
export interface ForestStats { near: number; middle: number; middleFar: number; standIn: number; total: number; chunks: number }

/** The forest: what to add to the scene, `update` (the lists for the camera), and the counts. */
export interface Forest { group: THREE.Group; update(camera: THREE.PerspectiveCamera): void; stats: ForestStats; bands: { near: number; middle: number; middleFar: number; standIn: number };
  /** The quality ladder's settings (src/render/look/quality.ts): the share of each band's budget drawn as trees (the rest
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

/** A picture of a tree's near level from the side (colour and alpha), rendered once: the stand-ins' texture, and the
 * tree's height and width, m. */
async function picture(renderer: THREE.WebGPURenderer, f: TreeFile): Promise<{ map: THREE.Texture; height: number; width: number; gain: number }> {
  const scene = new THREE.Scene(), box = new THREE.Box3();
  for (const p of f.near) { const m = new THREE.Mesh(p.geometry, p.material); scene.add(m); box.expandByObject(m); }
  const height = box.max.y, width = 2 * Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
  scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x5a5a40, 1.6));
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.2);
  sun.position.set(0.4, 1, 0.8);
  scene.add(sun);
  const cam = new THREE.OrthographicCamera(-width / 2, width / 2, height, 0, -100, 100);
  cam.position.set(0, 0, 50);
  // (Mipmapped: unfiltered, a far stand-in's few pixels each picked one texel of the picture, its sunlit tops
  // sparkling as pale wisps in the haze.)
  const rt = new THREE.RenderTarget(PICTURE, PICTURE, { samples: 4, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  // (The renderer put back as it was found: it is the page's, and another screen may be drawing with it.)
  const tone = renderer.toneMapping, was = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  await renderer.renderAsync(scene, cam);
  renderer.setRenderTarget(was);
  renderer.setClearColor(clear, alpha);
  renderer.toneMapping = tone;
  // Each picture scaled to the same mean brightness (CROWN, linear), so a beech's stand-in and a spruce's sit beside
  // the middle trees as they do (the first pictures, lit as rendered, came out pale).
  const px = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, PICTURE, PICTURE)) as Uint16Array;
  let sum = 0, n = 0;
  for (let k = 0; k < px.length; k += 4) {
    if (THREE.DataUtils.fromHalfFloat(px[k + 3]!) < 0.5) continue;
    sum += 0.2126 * THREE.DataUtils.fromHalfFloat(px[k]!) + 0.7152 * THREE.DataUtils.fromHalfFloat(px[k + 1]!) + 0.0722 * THREE.DataUtils.fromHalfFloat(px[k + 2]!);
    n++;
  }
  return { map: rt.texture, height, width, gain: n ? CROWN / (sum / n) : 1 };
}

/** The stand-ins of one variant: a quad per tree (its foot and scale an instance attribute), turned to the camera. */
function standIns(group: THREE.Group, pic: { map: THREE.Texture; height: number; width: number; gain: number }, capacity: number): { mesh: THREE.InstancedMesh; foot: THREE.InstancedBufferAttribute } {
  const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const foot = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  foot.setUsage(THREE.DynamicDrawUsage);
  const at = instancedBufferAttribute(foot) as unknown as THREE.Node<'vec4'>, centre = at.xyz, s = at.w;
  const toCam = cameraPosition.sub(centre), right = normalize(vec3(toCam.z, float(0), toCam.x.negate()));
  // Unlit: the picture holds its own light (a crown lit from above and the sun's side), dimmed to a middle tree's
  // average under the day's light.
  const mat = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.5 });
  const local = positionLocal;
  mat.positionNode = centre.add(right.mul(local.x.mul(pic.width).mul(s))).add(vec3(0, local.y.mul(pic.height).mul(s), 0));
  // (The picture is a render target, whose first row is its top; the quad's v runs up from its foot: sampled at v as
  // it stood, every stand-in was drawn upside down, its trunk in the air and its crown on the ground, the owner's
  // laptop's shot on the lowest rung, 2026-12-01. standInCheck.ts holds it upright.)
  const px = texture(pic.map, uv().flipY());
  // (Lit by the slope it stands on: slopeShade.ts.)
  // (Charred near a blast in the woods, thinned as its needles go: scorch.ts.)
  const burnt = scorchAt(centre.x, centre.z.negate());
  mat.colorNode = charred((BATTLE_LOOK === 'painted' ? paintTree(px.rgb.mul(pic.gain * STAND_IN_LIGHT)) : px.rgb.mul(pic.gain * STAND_IN_LIGHT)).mul(slopeShadeAt(centre.x, centre.z.negate())), burnt);
  mat.opacityNode = px.a.mul(kept(vec3(centre.x.add(uv().x.mul(pic.width).mul(s)), centre.y.add(uv().y.mul(pic.height).mul(s)), centre.z), burnt));
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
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
export async function forest(renderer: THREE.WebGPURenderer, t: AreaTrees, urls: readonly string[], groundAt: (x: number, y: number) => number): Promise<Forest> {
  const files = await Promise.all(urls.map(loadTree)), group = new THREE.Group();
  const near = files.map(f => new BandMeshes(group, f.near, true, 2048));
  // (The middle bands start at a quarter of their old size and grow when they must (BandMeshes.set): three sends a
  // band's whole instance buffer each time the woods are chosen again, so its size, not its use, is what each choice
  // costs; at 16,384 trees a mesh the dive's choices queued a megabyte a mesh.)
  const middle = files.map(f => new BandMeshes(group, f.middle, true, 4096));
  const middleFar = files.map(f => new BandMeshes(group, f.middle, false, 4096));
  const pics: { map: THREE.Texture; height: number; width: number; gain: number }[] = [];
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
  // The bands this frame: the measure's, widened with the camera's height over the ground (the play camera, 300 to
  // 1,500 m up, sees trees as large as a low camera does at the same distance: they keep their level and their shadows).
  const b = { near: 0, middle: 0, middleFar: 0, standIn: 0 };
  let budgetShare = 1, standInsOnly = false;
  const update = (camera: THREE.PerspectiveCamera) => {
    camera.getWorldDirection(dir);
    // (The move and the turn that choose again grow with the camera's height: its bands are as wide, and from the
    // table's or the dive's kilometres up a few metres moved every frame chose all the woods again each frame, 20 ms.)
    const high = Math.max(1, (camera.position.y - groundAt(camera.position.x, -camera.position.z)) / 250);
    if (camera.position.distanceTo(last) < RECHOOSE * high && dir.angleTo(lastDir) < RETURN * Math.min(high, 4)) return;
    last.copy(camera.position);
    lastDir.copy(dir);
    const alt = Math.max(0, camera.position.y - groundAt(camera.position.x, -camera.position.z));
    Object.assign(b, { near: BANDS.near, middle: Math.max(BANDS.middle, alt * MIDDLE_PER_ALT), middleFar: Math.max(BANDS.middleFar, alt * FAR_PER_ALT), standIn: Math.max(BANDS.standIn, alt * STAND_PER_ALT) });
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
