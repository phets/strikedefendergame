/**
 * The day's post chain (a video game): the scene with its normals, motion, glow and water written, GTAO (ambient
 * occlusion), the water's reflections (waterMirror.ts), the explosions' glare (glare.ts), the grade, TRAA or FXAA, the
 * picture's mood (postMood.ts), the overlay, AgX, and the marks laid on after it. The plain chain (the low rungs): the
 * scene alone, graded, maybe sharpened and drawn below the canvas's size.
 *
 * ```
 * full:  scene pass (output, normal, glow, water) -> SSR mix -> GTAO x grade + glare -> TRAA -> mood -> look grade
 * plain: scene pass (output) -> [sharpen] -> grade -> [FXAA] -> mood -> look grade
 * both:  -> overlay -> AgX (renderOutput) -> [glare's colour back] -> marks (tilt-shifted, shaded by the mood)
 * ```
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { convertToTexture, Fn, float, mrt, normalView, output, pass, renderOutput, screenSize, screenUV, uniform, vec2, vec4 } from 'three/tsl';
import { waterMaskOf } from '../ground/waterLook';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
// The grade's numbers are shared with the chapter screen's sand table (grade.ts: rich but natural, not acid meadows and
// orange roofs).
import { GRADE, graded as gradeOf } from '../core/grade';
import { BATTLE_LOOK, lampPool, lookGrade, tiltShifted } from '../core/battleLook';
import { glareOf, glowOutput } from './glare';
import type { MarkGpu } from '../marks/markLayer';
import { marksOver, type MarkUniforms } from '../marks/markNode';
import { hasFlag, tuned } from '../core/flags';
import { createPostMood } from './postMood';
import { mirrored } from './waterMirror';

/** GTAO's reach, m, and its share of the picture: 6 m and 80 %, so the houses' feet and the gaps between them read
 * from the battle camera (2.5 m, 60 % found little from 150 m up). */
const AO = { radius: 6, share: 0.8 } as const;
/** GTAO's picture size, a share of the canvas's: half (about a quarter of its cost; TRAA smooths the coarser shade,
 * and the shade is soft at 6 m anyway). */
const AO_SCALE = 0.5;

/** Whether `material` writes its normal for GTAO (dayPost): whatever writes depth does; a transparent effect drawn
 * without it (a puff, a trail, a glow) leaves what is behind it its own. */
export function writesNormal(material: Pick<THREE.Material, 'transparent' | 'depthWrite'>): boolean {
  return !material.transparent || material.depthWrite;
}

/** The day's post chain: the scene with its normals and motion, GTAO, the grade (saturation, contrast round mid-grey),
 * TRAA; the picture's mood (`setMood`: paused, hit); then `overlay` (the panes standing over the world,
 * src/render/cards) laid over it by its alpha, untouched by the haze, the occlusion, TRAA and the mood; AgX at the end.
 * `marks` (src/render/marks) are laid on the finished picture after AgX, in the screen's colours (crisp, in their
 * exact colours, running or paused), hidden by the world by its depth, under the overlay. */
export function dayPost(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, overlay?: { scene: THREE.Scene; camera: THREE.Camera }, marks?: { gpu: MarkGpu; u: MarkUniforms }): { render(): Promise<void>; configure(o: { ao: boolean; traa: boolean; sharpen?: boolean; fxaa?: boolean }): void; setMood(paused: number, hit: number, graded?: number, dip?: number): void; setScale(scale: number): void; dispose(): void; readonly output: { readonly node: THREE.Node | null; readonly transformed: boolean } } {
  /** A render pipeline for one configuration's output (configure): each keeps its own last quad, built once. */
  const makePipeline = () => { const p = new THREE.RenderPipeline(renderer); p.outputColorTransform = false; return p; };
  let pipeline = makePipeline();
  // (AgX and the screen's colour space applied in the last pass by `screen`, so the marks are laid after them.)
  // The picture's mood (postMood.ts): paused, hit, the console style's grade and a flash's dip.
  const mood = createPostMood();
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
  // woods' lists were made again (a camera jump). TRAA reprojects by the camera's own
  // motion instead, from the depth: what moves on its own (the aircraft, the vehicles, the smoke) is held by TRAA's
  // clamp to its neighbourhood.)
  // (The normals for GTAO only from what writes the depth GTAO reads with them: a transparent effect drawn without
  // depth (the smoke's puffs, the debris' trails, the dust, the glows) writes nothing there, so what is behind it keeps
  // its own (the attachment blended as the material is, a zero adding nothing). Unblended, as three leaves every
  // attachment but `output`, each puff's quad wrote its own facing normal over its whole square, seen or not, and GTAO
  // (half-size: the trails' stepped strips) lit that square out of the far water's shade. A transparent layer that writes depth (the
  // far ground's water and fields, farGround.ts) keeps writing its normal: left out, the lake behind the town lit up in
  // a wedge of its own.)
  const normal = Fn(({ material }: { material: THREE.Material }) => (writesNormal(material) ? vec4(normalView, 1) : vec4(0)));
  // (And the explosions' light alone, for their glare (glare.ts), blended as each material is.)
  // (And how much of each pixel is water (waterLook.ts), for three's screen-space reflections over it alone.)
  const waterMask = Fn(({ material }: { material: THREE.Material }) => { const m = waterMaskOf.get(material); return m ? vec4(m, 0, 0, output.a) : vec4(0, 0, 0, output.a); });
  scenePass.setMRT(mrt({ output, normal: normal(), glow: glowOutput(), water: waterMask() }).setBlendMode('normal', new THREE.BlendMode(THREE.MaterialBlending)).setBlendMode('glow', new THREE.BlendMode(THREE.MaterialBlending)));
  const depth = scenePass.getTextureNode('depth'), water = mirrored(scenePass, camera), color = water.color;
  // The explosions' glare (the full chain only): their light bloomed into the scene's, their colour given back after AgX.
  const glare = glareOf(scenePass.getTextureNode('glow'));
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
  gtao.resolutionScale = tuned('aoScale', AO_SCALE);
  // GTAO at 60 % (step 5: at 85 % it laid a broad dark band over the ground beside a wood's 27 m wall, darker than
  // its shadow).
  const withAo = grade(color.rgb.mul(gtao.getTextureNode().r.mul(AO.share).add(1 - AO.share)).add(glare.light));
  // (The plain chain's picture, and its depth, may be drawn below the canvas's size: `lowScale` of it.)
  const lowScale = uniform(1);
  // The plain chain (the picture settings' low rungs, quality.ts): the scene alone, graded; no normals or motion
  // written, no occlusion, no TRAA.
  const plainPass = pass(scene, camera), plain = plainPass.getTextureNode('output'), plainDepth = marks ? plainPass.getTextureNode('depth') : null;
  const over = (world: THREE.Node<'vec4'> | THREE.Node<'vec3'>) => (ui ? vec4((world as THREE.Node<'vec4'>).rgb.mul(float(1).sub(ui.a)).add(ui.rgb), 1) : world);
  /** The finished picture on the screen: `world` with the overlay over it, AgX and the screen's colour space; the marks
   * (src/render/marks: the call's lane and path, the countdown, the threat signs) laid between the two after AgX, in
   * their own colours, untouched by the grade, the drain and the tone map (else the countdown's amber reads brown, the
   * path grey-green while paused, the threat red salmon), still hidden by the world
   * through the scene's depth `d` (drawn at `scale` of the canvas). The overlay (the watch, the shelf) stays in front:
   * the marks' change to the picture weighed by what the overlay leaves of it. */
  const screen = (world: THREE.Node<'vec4'>, d: THREE.Node | null, scale: THREE.Node<'float'>, isFull: boolean): THREE.Node<'vec4'> => {
    const toned = renderOutput(over(world)) as unknown as THREE.Node<'vec4'>;
    // (The full chain's fire given its colour back after AgX: glare.ts.)
    const shown = isFull ? vec4(glare.recolour(toned.rgb, ui ? float(1).sub(ui.a) : float(1)), 1) as unknown as THREE.Node<'vec4'> : toned;
    if (!marks || !d) return shown;
    const bareToned = (renderOutput(world) as unknown as THREE.Node<'vec4'>).rgb;
    const bare = ui ? (isFull ? glare.recolour(bareToned) : bareToned) : shown.rgb, marked = marksOver(marks.gpu, marks.u, bare, d as THREE.TextureNode, scale);
    // The marks in the world's own screen effects (part of the 3D world: blurred, darkened and vignetted like the rest
    // of it): their change to the picture drawn to a target of its own,
    // blurred by the tilt-shift's own taps and radius (battleLook.ts), darkened by the lamp's pool and the mood's
    // darkening, then laid on after AgX: their colours stay the screen's own where they are in focus and lit, clear of
    // the grade's wash-out (the amber reads brown through AgX, the path grey-green through the pause's drain).
    // (A darkening of linear light shows weaker after AgX: its factor to the power 0.6, about the curve's slope there.)
    const change = marked.sub(bare), shade = mood.shade().mul(BATTLE_LOOK === 'painted' ? lampPool() : float(1)).pow(0.6);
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
  /** Each configuration's output, made once, in a pipeline of its own (the graphics panel switches them live: a TRAA
   * made again at every switch kept its predecessors, each with its history, and one copied a depth no longer drawn:
   * "reading 'depthTexture'"; and one pipeline given another output built its last quad's whole shader again at
   * every switch, some 60 ms on the laptop, twice a frame while a press's settings were built in slices: lookView.ts
   * warmLive). */
  const outputs = new Map<string, THREE.RenderPipeline>();
  const configure = (o: { ao: boolean; traa: boolean; sharpen?: boolean; fxaa?: boolean }) => {
    const key = `${o.ao} ${o.traa} ${!!o.sharpen} ${!!o.fxaa}`, known = outputs.get(key);
    if (known) { pipeline = known; return; }
    const graded = o.ao ? withAo : o.traa ? grade(color.rgb.add(glare.light)) : grade(o.sharpen ? sharp : plain.rgb);
    // (FXAA where there is no TRAA, if asked: a pass over the graded picture, before the overlay, which stays crisp. TRAA
    // jitters the picture each frame and settles over many: at a few frames a second its jitter showed as wobbling trees.)
    const traaNode = o.traa ? traa(graded, depth, cameraMotion, camera) : null;
    if (traaNode) made.push(traaNode as unknown as { dispose(): void });
    // (FXAA reads its input through a render target of its own, kept to be freed with the chain.)
    const fxaaNode = !traaNode && o.fxaa ? fxaa(vec4(graded, 1)) : null;
    if (fxaaNode) made.push(fxaaNode as unknown as { dispose(): void }, (fxaaNode as unknown as { textureNode: { dispose(): void } }).textureNode);
    const world = lookGrade(mood.apply(traaNode ?? (fxaaNode ? (fxaaNode as unknown as THREE.Node<'vec4'>) : graded)));
    // (The overlay (the watch) laid over the finished world, before AgX, and the marks after it: the last things drawn.)
    const full = o.ao || o.traa;
    // (The first configuration takes the pipeline made with the chain; each other a new one.)
    if (outputs.size) pipeline = makePipeline();
    pipeline.outputNode = screen(world, full ? depth : plainDepth, full ? float(1) : lowScale, full) as THREE.Node;
    outputs.set(key, pipeline);
    pipeline.needsUpdate = true;
  };
  // ?noao, ?notraa: test switches for the look pages.
  configure({ ao: !tuned('noao', 0), traa: !(tuned('notraa', 0) || hasFlag('notraa')) });
  return {
    // (For the tests: the last pass's node, and whether the pipeline tone maps it itself.)
    get output() { return { node: pipeline.outputNode, transformed: pipeline.outputColorTransform }; },
    render: async () => { track(); if (marks) { renderer.getSize(size); marks.u.update(camera, size.x, size.y, renderer.getPixelRatio()); } pipeline.render(); viewProjLast.value.copy(viewProj); }, configure,
    setMood: (p, h, g = 0, k = 0) => {
      mood.paused.value = p; mood.hit.value = h; mood.graded.value = g; mood.dip.value = k;
      // (The drain undone by its own amounts, the mood's saturation and darkening, for the wave board (app.ts).)
      if (marks) { marks.u.undrainSat.value = 1 / Math.max(0.2, 1 - p * 0.6 - g * 0.15); marks.u.undrainGain.value = 1 / Math.max(0.5, 1 - p * 0.1 - g * 0.1); }
    },
    // (The plain chain's picture drawn at `scale` of the canvas: the low rungs' full-size marks and overlay.)
    setScale: scale => { lowScale.value = scale; plainPass.setResolutionScale(scale); },
    // Its passes' and nodes' render targets, and the pipeline's quad (the one-page way back frees them all).
    dispose: () => {
      for (const n of [scenePass, plainPass, uiPass, gtao, cameraMotion, ...water.parts, ...made]) {
        const it = n as unknown as (Record<string, unknown> & { dispose?(): void; renderTarget?: { dispose(): void } }) | null;
        it?.dispose?.();
        it?.renderTarget?.dispose();
        // (A node's input made a texture of its own, TRAA's and FXAA's: its render target freed too.)
        for (const v of Object.values(it ?? {})) if ((v as { isRTTNode?: boolean } | null)?.isRTTNode) (v as { dispose(): void }).dispose();
      }
      glare.dispose();
      for (const p of outputs.values()) p.dispose();
    },
  };
}
