/**
 * The operations room's reflections (in the strike video game; the AAA audit's gap 12, 2026-12-19): the room seen once
 * from over the map table, a cube drawn and prefiltered (three's PMREM), and that picture reflected softly by the
 * room's lit surfaces: the steel, the varnish, the phones' plastic, each as glossy as its own roughness. Specular only:
 * the room's diffuse light stays its own (the bake's and the live lights'), so nothing matte gets brighter. The
 * see-through map's perspex and the recon TV's glass, drawn unlit, get a faint mirror of the troughs added at a
 * grazing look (Fresnel), the map's lines kept.
 *
 * Captured once, a few frames after the room is first drawn (its lights' tints set by then), and again after each live
 * rebuild (`?live=1`); its shaders built off the main thread first. `ROOM_REFLECT` scales it all (0 off: the graphics
 * panel's REFLECTIONS), live, no shader built again.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { collectingPipelines } from '../../render/core/rendererInternals';
import { tuned } from '../../render/core/flags';
import { cameraWorldMatrix, dot, float, mrt, normalView, output, pmremTexture, positionViewDirection, pow, roughness, uniform, vec4 } from 'three/tsl';

/** How strong the room's reflections are drawn (1 as set, 0 off: the graphics panel's REFLECTIONS). */
export const ROOM_REFLECT = uniform(1);

/** The capture: the cube's side, px, its near and far, m, and how many frames after the room is first drawn it waits. */
const CAPTURE = { sidePx: 128, nearM: 0.05, farM: 30, waitFrames: 20 } as const;

/** How much of the room the lit surfaces reflect, over what their roughness and Fresnel give it, at a mirror's
 * smoothness; it falls with the square of the roughness's complement to nothing on a matte face (the troughs' glints
 * on the varnish, the phones' plastic, the steel; the carpet, the plaster and the felt left as they were). */
const LIT_GAIN = tuned('reflectLit', 3);

/** The unlit glass faces, by their material's name: the share of the room each mirrors head-on (its Fresnel F0, a
 * dielectric's), its roughness (the prefiltered level read) and a gain over the rest (the perspex fainter, so its
 * map's lines stay on top). */
// (Gains set by eye in the 2x crops, 2026-12-19: at 1 the room's dim picture at a dielectric's 4 % read as nothing.)
const GLASS: Readonly<Record<string, { f0: number; rough: number; gain: number; isVec4: boolean }>> = {
  'lit board': { f0: 0.04, rough: 0.12, gain: tuned('reflectPane', 3), isVec4: true },
  'ops room recon tv glass': { f0: 0.04, rough: 0.06, gain: tuned('reflectTv', 4), isVec4: false },
};

/** A capture's step: none due, waiting its frames, its faces' shaders asked of the GPU's compiler (a face a frame),
 * waiting for them, or ready to draw. */
type Step = 'none' | 'waiting' | 'asking' | 'building' | 'ready';

/** What the module holds: the renderer and the room's scene it captures from `at`, the prefiltered target its
 * materials read, the materials already given it, and the capture under way (its step, its frames left, its cube). */
const held: { renderer: THREE.Renderer | null; scene: THREE.Scene | null; at: THREE.Vector3; target: THREE.RenderTarget | null; given: WeakSet<THREE.Material>;
  step: Step; framesLeft: number; cube: { target: THREE.CubeRenderTarget; camera: THREE.CubeCamera; face: number; made: Promise<unknown>[] } | null } = {
  renderer: null, scene: null, at: new THREE.Vector3(), target: null, given: new WeakSet(), step: 'none', framesLeft: 0, cube: null,
};

/** The room's reflection of the prefiltered room `env`: added to the lit material's specular light (three's radiance),
 * read along the view's reflection, bent toward the normal as the surface roughens (three's own EnvironmentNode's),
 * at the roughness's level; no diffuse light added. */
class RoomReflection extends THREE.LightingNode {
  constructor(private readonly env: THREE.Texture) { super(); }

  override setup(builder: THREE.NodeBuilder): null {
    const reflected = positionViewDirection.negate().reflect(normalView);
    const dir = roughness.pow(4).mix(reflected, normalView).normalize().transformDirection(cameraWorldMatrix);
    const smooth = float(1).sub(roughness).pow(2), radiance = pmremTexture(this.env, dir, roughness).mul(ROOM_REFLECT.mul(LIT_GAIN).mul(smooth));
    (builder.context as unknown as { radiance: THREE.Node<'vec3'> }).radiance.addAssign(radiance.rgb);
    return null;
  }
}

/** The glass face's mirror of `env` for `g` (GLASS): the room along the view's reflection at its level, by Schlick's
 * Fresnel. */
function glassMirror(env: THREE.Texture, g: (typeof GLASS)[string]): THREE.Node<'vec3'> {
  const view = positionViewDirection, dir = view.negate().reflect(normalView).transformDirection(cameraWorldMatrix);
  const facing = dot(normalView, view).abs().clamp(0, 1), fresnel = float(g.f0).add(float(1 - g.f0).mul(pow(float(1).sub(facing), 5)));
  return pmremTexture(env, dir, float(g.rough)).rgb.mul(fresnel).mul(ROOM_REFLECT.mul(g.gain));
}

/** Material `m` given the room's reflection `env`: a lit one its specular term, a glass face (GLASS) its mirror added to
 * its colour; anything else left. Once a material. */
function give(m: THREE.Material, env: THREE.Texture): void {
  if (held.given.has(m)) return;
  held.given.add(m);
  const glass = GLASS[m.name], node = m as THREE.MeshStandardNodeMaterial;
  if (glass) {
    const was = (node.colorNode ?? null) as THREE.Node<'vec4'> | null;
    if (!was) return;
    node.colorNode = glass.isVec4 ? vec4(was.rgb.add(glassMirror(env, glass)), was.a) : (was as unknown as THREE.Node<'vec3'>).add(glassMirror(env, glass));
    node.needsUpdate = true;
    return;
  }
  if (!(node as THREE.MeshStandardNodeMaterial).isMeshStandardNodeMaterial || !node.lights) return;
  // (Three's own environment term would add the room's light to the diffuse too: replaced by the specular alone.)
  (node as unknown as { setupEnvironment(): THREE.LightingNode }).setupEnvironment = () => new RoomReflection(env);
  node.needsUpdate = true;
}

/** Every material under `root` given the room's reflection (none yet held: nothing). */
function giveAll(root: THREE.Object3D): void {
  const env = held.target?.texture;
  if (!env) return;
  root.traverse(o => {
    const m = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).material : null;
    if (m) for (const x of Array.isArray(m) ? m : [m]) give(x, env);
  });
}

/** The ops room's `scene` made to reflect the room seen from `at` (room m), drawn by `renderer`: its materials given
 * the reflection (dark until the capture), the capture itself due (captureDue). Call once the room is built, before
 * its shaders are warmed. */
export function reflectRoom(renderer: THREE.Renderer, scene: THREE.Scene, at: THREE.Vector3): void {
  held.renderer = renderer; held.scene = scene; held.at.copy(at);
  if (!held.target) {
    // (An empty room's prefiltered target, the capture's later drawn into the same one: its materials keep their texture.)
    const empty = new THREE.Scene();
    empty.background = new THREE.Color(0);
    held.target = new THREE.PMREMGenerator(renderer).fromScene(empty, 0, CAPTURE.nearM, CAPTURE.farM, { size: CAPTURE.sidePx });
  }
  giveAll(scene);
  due();
}

/** The live rebuild's new room `built` given the reflection, and the room captured again. */
export function reflectRebuilt(built: THREE.Object3D): void {
  giveAll(built);
  if (held.scene) due();
}

/** A capture due CAPTURE.waitFrames table frames from now (one under way finishes first). */
function due(): void {
  if (held.step === 'none') { held.step = 'waiting'; held.framesLeft = CAPTURE.waitFrames; }
}

/** Called once a table frame, before its draw and with the table's renderer settings (tableRenderer.ts asTable): the
 * capture's frames counted, its shaders asked of the GPU's compiler a cube face a frame (made in the background, never
 * inside a draw: rendererInternals.ts collectingPipelines), then the room drawn into the cube and prefiltered into the
 * target the materials read. */
export function captureDue(): void {
  const { renderer, scene, target } = held;
  if (held.step === 'none' || !renderer || !scene || !target) return;
  if (held.step === 'waiting' && held.framesLeft-- <= 0) held.cube = cubeAt(held.at);
  const cube = held.cube;
  if (!cube) return;
  if (held.step === 'asking') {
    collectingPipelines(renderer, cube.made, () => drawFace(renderer, scene, cube, cube.face));
    if (++cube.face === 6) { held.step = 'building'; void Promise.all(cube.made).then(() => { held.step = 'ready'; }, () => { held.step = 'ready'; }); }
  } else if (held.step === 'ready') {
    asCapture(renderer, () => cube.camera.update(renderer, scene));
    const pmrem = new THREE.PMREMGenerator(renderer);
    // (Its types ask a cube target for the result; three's own code passes its 2D one, as here.)
    pmrem.fromCubemap(cube.target.texture, target as unknown as THREE.CubeRenderTarget);
    pmrem.dispose(); cube.target.dispose(); held.cube = null; held.step = 'none';
  }
}

/** The capture's cube at `at`, its shaders' asking begun. */
function cubeAt(at: THREE.Vector3): NonNullable<typeof held.cube> {
  const target = new THREE.CubeRenderTarget(CAPTURE.sidePx, { type: THREE.HalfFloatType });
  // (Named as the chain's picture: the room's materials write their marks by name (relief.ts markRoom), and a target
  // with none of their names gave their shaders no output at all.)
  target.texture.name = 'output';
  const camera = new THREE.CubeCamera(CAPTURE.nearM, CAPTURE.farM, target);
  camera.position.copy(at);
  camera.coordinateSystem = held.renderer!.coordinateSystem; camera.updateCoordinateSystem();
  camera.updateMatrixWorld(true);
  held.step = 'asking';
  return { target, camera, face: 0, made: [] };
}

/** The room `scene` drawn into `cube`'s face `face`, writing the capture's outputs; the renderer's target put back. */
function drawFace(renderer: THREE.Renderer, scene: THREE.Scene, cube: NonNullable<typeof held.cube>, face: number): void {
  const was = renderer.getRenderTarget(), wasFace = renderer.getActiveCubeFace(), wasMip = renderer.getActiveMipmapLevel();
  asCapture(renderer, () => {
    renderer.setRenderTarget(cube.target, face);
    try { renderer.render(scene, cube.camera.children[face] as THREE.Camera); } finally { renderer.setRenderTarget(was, wasFace, wasMip); }
  });
}

/** The capture's own outputs: the picture alone, by its name (the room's materials' marks dropped). */
const CAPTURE_OUT = mrt({ output });

/** `draw` run with the renderer writing the capture's outputs and clearing each face, its own way put back after. */
function asCapture(renderer: THREE.Renderer, draw: () => void): void {
  const was = renderer.getMRT(), wasClear = renderer.autoClear;
  renderer.setMRT(CAPTURE_OUT); renderer.autoClear = true;
  try { draw(); } finally { renderer.setMRT(was); renderer.autoClear = wasClear; }
}
