/**
 * The look trial's step 4: the light of a sunny summer's day over the patch, to the mood of the owner's references
 * (sunny, saturated, high in contrast). Three r186's WebGPU pieces, set for this place:
 *
 * - a physical sky (SkyMesh: Rayleigh and Mie scattering) with the sun where the light is;
 * - the sun about 38° high from the south-south-west (late morning), warm, with shadows over the patch; a blue fill
 *   from the sky and a warm one from the ground;
 * - haze: distance haze in the sky's colour, and a thin height fog lying in the Ulster's valley (TSL's height fog
 *   squares density × height below its top × view depth, so its density is of the order of 1e-5);
 * - the post chain: GTAO (ambient occlusion), a grade (more saturation and contrast), AgX, TRAA (temporal
 *   antialiasing: the fields' rows and the edges' fine lines without shimmer).
 *
 * The cloud shadows drifting over the ground are the ground material's (patchGround.ts `cloudShadows`).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { convertToTexture, densityFogFactor, Fn, exponentialHeightFogFactor, float, fog, mrt, normalView, output, pass, rangeFogFactor, renderOutput, saturation, screenSize, screenUV, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { waterMaskOf } from '../ground/waterLook';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
// The grade's numbers are shared with the chapter screen's sand table (grade.ts; saturation 1.25 in step 4, the lead on
// step 6: "rich but natural", not acid meadows and orange roofs).
import { GRADE, graded as gradeOf } from './grade';
import { BATTLE_LOOK, lampPool, lookGrade, tiltShifted } from './battleLook';
import { glareOf, glowOutput } from './glare';
import { laidOver, syncCamera, upsampled } from './fxComposite';
import { FX_SCENE, useSceneDepth } from '../units/blast/halfFx';

/** The explosions' pass's size, a share of the screen's (halfFx.ts; `?fxScale=1` the full size, for the measures and the pictures' before). */
const FX_SCALE = Number(new URLSearchParams(globalThis.location?.search ?? '').get('fxScale') ?? 0.5);
import type { MarkGpu } from '../marks/markLayer';
import { marksOver, type MarkUniforms } from '../marks/markNode';

/** GTAO's reach, m, and its share of the picture: 6 m and 80 % (the village study's C, the owner's pick of 2026-12-02:
 * the houses' feet and the gaps between them read from the battle camera; 2.5 m, 60 % found little from 150 m up). */
const AO = { radius: 6, share: 0.8 } as const;

/** The sun: its height above the horizon and its bearing (from north, clockwise), degrees. (Low, 20°: the owner's pick
 * of the village study, village-aaa D, 2026-12-02: long shadows anchor every house and hedge at every zoom.) */
export const SUN = { el: 20, az: 200 } as const;
/** The haze's colour near the horizon (the sky's own there, a little greyed). */
const HAZE = new THREE.Color(0xc9d8e6);
/** The valley floor round Geisa (m above sea level) and how far above it the height fog reaches. */
const VALLEY = 285, FOG_TOP = 330;

/** A setting from the page's URL for the look pages' tests (?sunEl=30&fill=0.7...), else `fallback`. */
function tuned(name: string, fallback: number): number {
  const v = Number(new URLSearchParams(globalThis.location?.search ?? '').get(name));
  return Number.isFinite(v) && v !== 0 ? v : fallback;
}

/** The sun's direction (towards it) in three's axes. */
export function sunDirection(): THREE.Vector3 {
  const el = (tuned('sunEl', SUN.el) * Math.PI) / 180, az = (tuned('sunAz', SUN.az) * Math.PI) / 180;
  // Bearing from north clockwise: east is +x, north is −z in three.
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

/** The day's light set on `scene` round `focus` (three's axes): the sky, the sun with its shadows over `ground`, the
 * fills and the haze. */
export function lightTheDay(renderer: THREE.WebGPURenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, ground: THREE.Mesh, focus: THREE.Vector3): void {
  const dir = sunDirection();
  const sky = new SkyMesh();
  sky.scale.setScalar(60000);
  sky.turbidity.value = 2.6;
  sky.rayleigh.value = 1.1;
  sky.mieCoefficient.value = 0.004;
  sky.mieDirectionalG.value = 0.82;
  sky.sunPosition.value.copy(dir);
  scene.add(sky);
  scene.background = null;
  // (Warm, as a low sun is: the study's D.)
  sun.color.set(0xffd9a8);
  sun.intensity = tuned('sun', 5.2);
  sun.position.copy(focus).addScaledVector(dir, 6000);
  sun.target.position.copy(focus);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -1600, right: 1600, top: 1600, bottom: -1600, near: 100, far: 14000 });
  sun.shadow.bias = -0.0005;
  ground.castShadow = ground.receiveShadow = true;
  renderer.shadowMap.enabled = true;
  for (const o of scene.children) {
    const h = o as THREE.HemisphereLight;
    if (h.isHemisphereLight) { h.color.set(0x9ec4f0); h.groundColor.set(0x6b5a3e); h.intensity = tuned('fill', 0.85); }
  }
  // Distance haze from 3 km, and the valley's thin height fog.
  type F = THREE.Node<'float'>;
  const far = rangeFogFactor(float(3000), float(16000)) as unknown as F, low = exponentialHeightFogFactor(float(0.000006), float(FOG_TOP)) as unknown as F;
  scene.fog = null;
  scene.fogNode = fog(vec3(HAZE.r, HAZE.g, HAZE.b), far.max(low.mul(0.35)));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = GRADE.exposure;
  void VALLEY;
}

/** The game's look view (lookView.ts), with the far ground round the patch (farGround.ts): depth haze only, over real
 * ground, thickening with the distance from the camera (never a wall at a map coordinate), translucent, the colour of
 * the sky near the horizon (the lead on the first edge: "haze the colour of the sky near the horizon and translucent, so
 * ground shows through it until far away"). */
export function depthHaze(scene: THREE.Scene): void {
  type F = THREE.Node<'float'>;
  // (No valley fog here: over the far ground's low fields it pooled into white blotches.)
  const depth = densityFogFactor(float(1 / DEPTH_HAZE.halfAt)) as unknown as F;
  scene.fogNode = fog(vec3(HORIZON.r, HORIZON.g, HORIZON.b), depth.mul(DEPTH_HAZE.most));
}

/** The depth haze: the distance at which it reaches 63 % of DEPTH_HAZE.most (exp2: a tenth at a third of it), m, and its
 * most; and the sky's colour near the horizon (the day's sky shader at the horizon, measured off its pictures). */
const DEPTH_HAZE = { halfAt: 7000, most: 0.96 } as const, HORIZON = new THREE.Color(0xd4e0ea);

/** The battle's fill (cascadeShadows): the sky's colour, the ground's bounce and their strength (the aircraft's close-up
 * page lights its model with the same, look/aircraft.html). */
export const FILL = { sky: 0xb4cce6, ground: 0xa58458, strength: 1.15 } as const;

/** The sun's shadows in cascades (from step 5, for the trees): four, split between near and far, out to 4 km, so a
 * tree's shadow is sharp at treetop and the patch's still fall from 1,500 m. And more of the sky's fill in `scene`: the
 * first pictures' shade under the woods was blue-black, darker than a sunny day's shade (about a quarter of the sun's
 * side, not a sixth). */
export function cascadeShadows(scene: THREE.Scene, sun: THREE.DirectionalLight): void {
  for (const o of scene.children) {
    const h = o as THREE.HemisphereLight;
    // (Its ground half warm and brighter: the sunlit ground's bounce, so a wall in shade is warm, not grey.)
    if (h.isHemisphereLight) { h.color.set(FILL.sky); h.groundColor.set(FILL.ground); h.intensity = tuned('fill', FILL.strength); }
  }
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 12000 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.3;
  const csm = new CSMShadowNode(sun, { cascades: 4, maxFar: 4000, mode: 'practical', lightMargin: 800 });
  csm.fade = true;
  sun.shadow.shadowNode = csm;
}

/** Whether `material` writes its normal for GTAO (dayPost): whatever writes depth does; a transparent effect drawn
 * without it (a puff, a trail, a glow) leaves what is behind it its own. */
export function writesNormal(material: Pick<THREE.Material, 'transparent' | 'depthWrite'>): boolean {
  return !material.transparent || material.depthWrite;
}

/** The day's post chain: the scene with its normals and motion, GTAO, the grade (saturation, contrast round mid-grey),
 * TRAA; the picture's mood (`setMood`: paused, hit); then `overlay` (the panes standing over the world,
 * src/render/cards) laid over it by its alpha, untouched by the haze, the occlusion, TRAA and the mood; AgX at the end.
 * `marks` (src/render/marks) are laid on the finished picture after AgX, in the screen's colours (the owner's AAA
 * standard: crisp, in their exact colours, running or paused), hidden by the world by its depth, under the overlay. */
export function dayPost(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, overlay?: { scene: THREE.Scene; camera: THREE.Camera }, marks?: { gpu: MarkGpu; u: MarkUniforms }): { render(): Promise<void>; configure(o: { ao: boolean; traa: boolean; sharpen?: boolean; fxaa?: boolean }): void; setMood(paused: number, hit: number, graded?: number, dip?: number): void; setScale(scale: number): void; dispose(): void; readonly output: { readonly node: THREE.Node | null; readonly transformed: boolean } } {
  const pipeline = new THREE.RenderPipeline(renderer);
  // (AgX and the screen's colour space applied in the last pass by `screen`, so the marks are laid after them.)
  pipeline.outputColorTransform = false;
  // The picture's mood (the lead, 2026-11-26: "on pause the scene visibly changes ... a short hit treatment when the
  // held position takes damage. Cheap at rung 0"): two numbers into the one pass every rung already makes, so no
  // shader is built again when they change. Paused (0 to 1): the colour drained to 40 %, a tenth darker, the edges
  // darkened by up to 70 % (the orders, drawn over the canvas, stay bright); hit (0 to 1): the frame's outer band
  // (its outer 11 %) darkened toward a deep red, a third at most (the lead: "the map can no longer be read" at more).
  // Graded (0 or 1): the `console` style's world, 0.9 as bright and 0.85 as saturated, so its phosphor marks read (the
  // style's mock-up; nothing in the other styles).
  // Dip (0 to 1): an explosion's flash (booms.ts), the picture down to 0.8 for a moment, so the flash reads as blinding.
  const paused = uniform(0), hit = uniform(0), graded = uniform(0), dip = uniform(0);
  /** The pause's darkened edges (0 in the middle, 1 at the frame's corners) and the hit's band (its outer 11 %). */
  const pauseEdge = smoothstep(0.18, 0.7, screenUV.sub(0.5).mul(vec2(1.25, 1)).length());
  const hitBand = () => { const near = screenUV.x.min(float(1).sub(screenUV.x)).min(screenUV.y).min(float(1).sub(screenUV.y)); return float(1).sub(smoothstep(0, 0.11, near)).mul(hit); };
  /** How much the mood darkens this pixel (linear light): the pause's tenth and its edges, the console style's tenth,
   * a flash's dip and the hit's band; its drain of colour and the hit's red left out (the marks', below, keep theirs). */
  const moodShade = () => float(1).sub(paused.mul(0.1)).sub(graded.mul(0.1)).mul(float(1).sub(dip.mul(0.2))).mul(float(1).sub(pauseEdge.mul(paused.mul(0.7)))).mul(float(1).sub(hitBand().mul(0.3)));
  const mood = (c: THREE.Node<'vec4'> | THREE.Node<'vec3'>) => {
    const edge = pauseEdge;
    const drained = saturation((c as THREE.Node<'vec4'>).rgb, float(1).sub(paused.mul(0.6)).sub(graded.mul(0.15))).mul(float(1).sub(paused.mul(0.1)).sub(graded.mul(0.1)));
    const dipped = drained.mul(float(1).sub(dip.mul(0.2)));
    const shut = dipped.mul(float(1).sub(edge.mul(paused.mul(0.7))));
    // (The hit darkens the band and lays a pure red in it: a red wash, mixed or multiplied, came out orange and brown
    // through AgX.)
    const band = hitBand();
    return vec4(shut.mul(float(1).sub(band.mul(0.3))).add(vec3(0.06, 0, 0).mul(band)), 1) as unknown as THREE.Node<'vec4'>;
  };
  // (The overlay's pass clears to nothing, so its colour comes premultiplied by its alpha.)
  const uiPass = overlay ? pass(overlay.scene, overlay.camera) : null, ui = uiPass ? uiPass.getTextureNode('output') : null;
  /** The grade: richer colour, and contrast round mid-grey (0.18 linear). The contrast is a power round mid-grey, so it
   * steepens the middle without crushing the shade to black (a straight line round 0.18 took 0.05 to 0.02: step 5's
   * black shade under the woods). */
  const grade = (lit: THREE.Node<'vec3'>) => gradeOf(lit, tuned('sat', GRADE.saturation));
  // The full chain: the scene with its normals and motion, GTAO, the grade, TRAA.
  const scenePass = pass(scene, camera);
  // (No velocity written by the scene: with it three keeps every instanced mesh's previous matrices, copying and
  // sending the whole of each buffer every frame, used or not: about 9 MB a frame and seconds of slow frames when the
  // woods' lists were made again (the Architect's camera jump to the aircraft). TRAA reprojects by the camera's own
  // motion instead, from the depth: what moves on its own (the aircraft, the vehicles, the smoke) is held by TRAA's
  // clamp to its neighbourhood.)
  // (The normals for GTAO only from what writes the depth GTAO reads with them: a transparent effect drawn without
  // depth (the smoke's puffs, the debris' trails, the dust, the glows) writes nothing there, so what is behind it keeps
  // its own (the attachment blended as the material is, a zero adding nothing). Unblended, as three leaves every
  // attachment but `output`, each puff's quad wrote its own facing normal over its whole square, seen or not, and GTAO
  // (half-size: the trails' stepped strips) lit that square out of the far water's shade: the owner's "a square area
  // around the smoke that is brighter than its surroundings", 2026-11-29. A transparent layer that writes depth (the
  // far ground's water and fields, farGround.ts) keeps writing its normal: left out, the lake behind the town lit up in
  // a wedge of its own.)
  const normal = Fn(({ material }: { material: THREE.Material }) => (writesNormal(material) ? vec4(normalView, 1) : vec4(0)));
  // (And the explosions' light alone, for their glare (glare.ts), blended as each material is.)
  // (And how much of each pixel is water (waterLook.ts), for three's screen-space reflections over it alone.)
  const waterMask = Fn(({ material }: { material: THREE.Material }) => { const m = waterMaskOf.get(material); return m ? vec4(m, 0, 0, output.a) : vec4(0, 0, 0, output.a); });
  scenePass.setMRT(mrt({ output, normal: normal(), glow: glowOutput(), water: waterMask() }).setBlendMode('normal', new THREE.BlendMode(THREE.MaterialBlending)).setBlendMode('glow', new THREE.BlendMode(THREE.MaterialBlending)));
  // The explosions' fire and smoke drawn at half size in a pass of their own (halfFx.ts: a carpet landing close took
  // the GPU 17 to 23 ms a frame in their fill), each of their pixels hidden by the scene's depth itself, and laid over
  // the scene's picture by a depth-aware upsampling (fxComposite.ts), before the water's reflections, the occlusion and
  // the glare read it, as when they were drawn in the scene's pass.
  const fxPass = pass(FX_SCENE, camera);
  fxPass.setResolutionScale(FX_SCALE);
  fxPass.setMRT(mrt({ output, glow: glowOutput() }).setBlendMode('glow', new THREE.BlendMode(THREE.MaterialBlending)));
  const fxColor = fxPass.getTextureNode('output'), fxGlow = fxPass.getTextureNode('glow');
  const depth = scenePass.getTextureNode('depth');
  const withFx = convertToTexture(laidOver(scenePass.getTextureNode('output'), upsampled(fxColor, depth))) as unknown as THREE.TextureNode;
  const water = mirrored(scenePass, camera, withFx), color = water.color;
  // The explosions' glare (the full chain only): their light bloomed into the scene's, their colour given back after AgX.
  const glare = glareOf(laidOver(scenePass.getTextureNode('glow'), upsampled(fxGlow, depth)));
  // The camera's motion at each pixel, as three's velocity (this frame's NDC less the last's, unjittered): the point
  // under the pixel (from the depth, by this frame's inverse view-projection) seen by the last frame's.
  const viewProjLast = uniform(new THREE.Matrix4()), viewProjInverse = uniform(new THREE.Matrix4());
  const ndc = vec2(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)));
  const world = viewProjInverse.mul(vec4(ndc, depth.sample(screenUV).x, 1));
  const last = viewProjLast.mul(vec4(world.xyz.div(world.w), 1));
  const cameraMotion = convertToTexture(vec4(ndc.sub(last.xy.div(last.w)), 0, 1));
  const viewProj = new THREE.Matrix4(), size = new THREE.Vector2();
  let hasLast = false;
  /** This frame's matrices set (before TRAA jitters the projection), the last frame's kept. */
  const track = () => {
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!hasLast) { viewProjLast.value.copy(viewProj); hasLast = true; }
    viewProjInverse.value.copy(viewProj).invert();
  };
  // (Reaching 2.5 m, not GTAO's 0.25: from the play view that found nothing; this darkens the gaps between houses and
  // the ground at their walls.)
  const gtao = ao(depth, scenePass.getTextureNode('normal'), camera);
  gtao.radius.value = tuned('aoRadius', AO.radius);
  // GTAO at 60 % (step 5: at 85 % it laid a broad dark band over the ground beside a wood's 27 m wall, darker than
  // its shadow).
  const withAo = grade(color.rgb.mul(gtao.getTextureNode().r.mul(AO.share).add(1 - AO.share)).add(glare.light));
  // (The plain chain's picture, and its depth, may be drawn below the canvas's size: `lowScale` of it.)
  const lowScale = uniform(1);
  // The plain chain (the picture settings' low rungs, quality.ts): the scene alone, graded; no normals or motion
  // written, no occlusion, no TRAA.
  const plainPass = pass(scene, camera), plainAllDepth = plainPass.getTextureNode('depth'), plainDepth = marks ? plainAllDepth : null;
  // (The explosions laid over the plain chain's picture as over the full one's.)
  const plain = convertToTexture(laidOver(plainPass.getTextureNode('output'), upsampled(fxColor, plainAllDepth))) as unknown as THREE.TextureNode;
  const over = (world: THREE.Node<'vec4'> | THREE.Node<'vec3'>) => (ui ? vec4((world as THREE.Node<'vec4'>).rgb.mul(float(1).sub(ui.a)).add(ui.rgb), 1) : world);
  /** The finished picture on the screen: `world` with the overlay over it, AgX and the screen's colour space; the marks
   * (src/render/marks: the call's lane and path, the countdown, the threat signs) laid between the two after AgX, in
   * their own colours, untouched by the grade, the drain and the tone map (the owner's AAA standard, 2026-11-29: the
   * countdown's amber read brown, the path grey-green while paused, the threat red salmon), still hidden by the world
   * through the scene's depth `d` (drawn at `scale` of the canvas). The overlay (the watch, the shelf) stays in front:
   * the marks' change to the picture weighed by what the overlay leaves of it. */
  const screen = (world: THREE.Node<'vec4'>, d: THREE.Node | null, scale: THREE.Node<'float'>, isFull: boolean): THREE.Node<'vec4'> => {
    const toned = renderOutput(over(world)) as unknown as THREE.Node<'vec4'>;
    // (The full chain's fire given its colour back after AgX: glare.ts.)
    const shown = isFull ? vec4(glare.recolour(toned.rgb, ui ? float(1).sub(ui.a) : float(1)), 1) as unknown as THREE.Node<'vec4'> : toned;
    if (!marks || !d) return shown;
    const bareToned = (renderOutput(world) as unknown as THREE.Node<'vec4'>).rgb;
    const bare = ui ? (isFull ? glare.recolour(bareToned) : bareToned) : shown.rgb, marked = marksOver(marks.gpu, marks.u, bare, d as THREE.TextureNode, scale);
    // The marks in the world's own screen effects (the owner's ruling, 2026-11-30: "part of the 3D world, so they get
    // blurred, darkened and vignetted like the rest of it"): their change to the picture drawn to a target of its own,
    // blurred by the tilt-shift's own taps and radius (battleLook.ts), darkened by the lamp's pool and the mood's
    // darkening, then laid on after AgX: their colours stay the screen's own where they are in focus and lit, clear of
    // the grade's wash-out (#302: the amber read brown through AgX, the path grey-green through the pause's drain).
    // (A darkening of linear light shows weaker after AgX: its factor to the power 0.6, about the curve's slope there.)
    const change = marked.sub(bare), shade = moodShade().mul(BATTLE_LOOK === 'painted' ? lampPool() : float(1)).pow(0.6);
    let laid: THREE.Node<'vec3'> = change.mul(shade);
    if (BATTLE_LOOK === 'painted') {
      const own = convertToTexture(vec4(change, 1)) as THREE.TextureNode;
      made.push(own as unknown as { dispose(): void });
      laid = tiltShifted(own, own.sample(screenUV).rgb).mul(shade);
    }
    return vec4(ui ? shown.rgb.add(laid.mul(float(1).sub(ui.a))) : shown.rgb.add(laid), 1) as unknown as THREE.Node<'vec4'>;
  };
  // A sharpened plain picture (the lowest rungs, drawn well below the screen's size and scaled up by the page): the
  // picture less a quarter of its four neighbours, each a pixel away.
  // (The plain chain's picture may be drawn below the canvas's size (`setScale`): the last pass, the marks and the
  // overlay at the canvas's own, its picture scaled up there. Its pixel's size in the picture's texels: `lowTexel`.)
  const texel = vec2(1, 1).div(screenSize.mul(lowScale)), at = (dx: number, dy: number) => plain.sample(screenUV.add(texel.mul(vec2(dx, dy)))).rgb;
  const sharp = at(0, 0).mul(2).sub(at(1, 0).add(at(-1, 0)).add(at(0, 1)).add(at(0, -1)).mul(0.25)).max(0);
  /** The nodes with targets of their own made for the configurations used (each TRAA's history), freed with the chain. */
  const made: { dispose(): void }[] = [];
  /** Whether the full chain is in use (the explosions hidden by its depth; the plain chain's otherwise). */
  let isFull = true;
  const fullSize = new THREE.Vector2(), halfSize = new THREE.Vector2();
  /** The explosions' pass given the scene's depth in use and its sizes, and the composite the camera's planes. */
  const syncFx = () => {
    renderer.getDrawingBufferSize(fullSize);
    if (!isFull) fullSize.multiplyScalar(lowScale.value).floor();
    renderer.getDrawingBufferSize(halfSize).multiplyScalar(FX_SCALE).floor();
    useSceneDepth((isFull ? depth : plainAllDepth).value, fullSize, halfSize);
    syncCamera(camera);
  };
  const configure = (o: { ao: boolean; traa: boolean; sharpen?: boolean; fxaa?: boolean }) => {
    const graded = o.ao ? withAo : o.traa ? grade(color.rgb.add(glare.light)) : grade(o.sharpen ? sharp : plain.rgb);
    // (FXAA where there is no TRAA, if asked: a pass over the graded picture, before the overlay, which stays crisp. TRAA
    // jitters the picture each frame and settles over many: at a few frames a second its jitter showed as wobbling trees.)
    const traaNode = o.traa ? traa(graded, depth, cameraMotion, camera) : null;
    if (traaNode) made.push(traaNode as unknown as { dispose(): void });
    // (FXAA reads its input through a render target of its own, kept to be freed with the chain.)
    const fxaaNode = !traaNode && o.fxaa ? fxaa(vec4(graded, 1)) : null;
    if (fxaaNode) made.push(fxaaNode as unknown as { dispose(): void }, (fxaaNode as unknown as { textureNode: { dispose(): void } }).textureNode);
    const world = lookGrade(mood(traaNode ?? (fxaaNode ? (fxaaNode as unknown as THREE.Node<'vec4'>) : graded)));
    // (The overlay (the watch) laid over the finished world, before AgX, and the marks after it: the last things drawn.)
    const full = o.ao || o.traa;
    isFull = full;
    pipeline.outputNode = screen(world, full ? depth : plainDepth, full ? float(1) : lowScale, full) as THREE.Node;
    pipeline.needsUpdate = true;
  };
  // ?noao, ?notraa: test switches for the look pages.
  configure({ ao: !tuned('noao', 0), traa: !(tuned('notraa', 0) || new URLSearchParams(globalThis.location?.search ?? '').has('notraa')) });
  return {
    // (For the tests: the last pass's node, and whether the pipeline tone maps it itself.)
    get output() { return { node: pipeline.outputNode, transformed: pipeline.outputColorTransform }; },
    render: async () => {
      track(); syncFx();
      if (marks) { renderer.getSize(size); marks.u.update(camera, size.x, size.y, renderer.getPixelRatio()); }
      pipeline.render();
      viewProjLast.value.copy(viewProj);
    }, configure,
    setMood: (p, h, g = 0, k = 0) => {
      paused.value = p; hit.value = h; graded.value = g; dip.value = k;
      // (The drain undone by its own amounts, mood()'s saturation and darkening, for the wave board (app.ts).)
      if (marks) { marks.u.undrainSat.value = 1 / Math.max(0.2, 1 - p * 0.6 - g * 0.15); marks.u.undrainGain.value = 1 / Math.max(0.5, 1 - p * 0.1 - g * 0.1); }
    },
    // (The plain chain's picture drawn at `scale` of the canvas: the low rungs' full-size marks and overlay.)
    setScale: scale => { lowScale.value = scale; plainPass.setResolutionScale(scale); },
    // Its passes' and nodes' render targets, and the pipeline's quad (the one-page way back frees them all).
    dispose: () => {
      for (const n of [scenePass, plainPass, fxPass, withFx, plain, uiPass, gtao, cameraMotion, ...water.parts, ...made]) {
        const it = n as unknown as (Record<string, unknown> & { dispose?(): void; renderTarget?: { dispose(): void } }) | null;
        it?.dispose?.();
        it?.renderTarget?.dispose();
        // (A node's input made a texture of its own, TRAA's and FXAA's: its render target freed too.)
        for (const v of Object.values(it ?? {})) if ((v as { isRTTNode?: boolean } | null)?.isRTTNode) (v as { dispose(): void }).dispose();
      }
      glare.dispose();
      pipeline.dispose();
    },
  };
}

/** The scene pass's picture (`color`: the explosions laid over it) with what stands on the banks mirrored in the water (waterLook.ts; the full chain's rungs
 * only, the plain chain has none): three's screen-space reflections at half size over the pass's water mask, laid over the water's own
 * sky by the reflections' strength. */
function mirrored(scenePass: ReturnType<typeof pass>, camera: THREE.Camera, color: THREE.TextureNode): { color: THREE.Node<'vec4'>; parts: readonly unknown[] } {
  const mask = scenePass.getTextureNode('water').r;
  const node = ssr(color, scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal') as unknown as THREE.Node<'vec3'>, { metalnessNode: mask, roughnessNode: float(0.02), camera });
  node.resolutionScale = 0.5;
  node.maxDistance.value = 80;
  node.thickness.value = 1.5;
  node.quality.value = 0.5;
  const refl = node.getTextureNode().sample(screenUV).rgb, hit = smoothstep(0.0005, 0.01, refl.r.add(refl.g).add(refl.b)).mul(mask);
  // (Made a texture of its own: inlined, TRAA's resolve sampled 17 textures, over the per-stage limit of 16.)
  const mixed = convertToTexture(vec4(color.rgb.mul(float(1).sub(hit.mul(0.45))).add(refl.mul(mask).mul(0.9)), color.a));
  // (Its parts with render targets of their own, freed with the chain.)
  return { color: mixed as unknown as THREE.Node<'vec4'>, parts: [node, mixed] };
}
