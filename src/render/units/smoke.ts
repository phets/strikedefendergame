/**
 * Smoke and fire (the AAA list's smoke, and the lead's effects pass after it: "dust from a hit should be pale and
 * short-lived, a burning vehicle a dark oily column with a fire glow at its foot that lights the walls near it, ... the
 * puffs have no light side and shadow side, and they cast nothing on the ground"):
 *
 * - **dust** over each hit: pale earth thrown up, a few puffs low and short-lived (DUST);
 * - **a burning wreck**: from the moment a vehicle is seen knocked out, a dark oily column rising and leaning
 *   downwind (FIRE.s), then thinning (FIRE.fade); a flickering glow at its foot, and, for the wrecks nearest the
 *   camera, a real point light, so the walls and ground near it are lit orange;
 * - **a hurt enemy vehicle**: a thin grey stream off its deck, and a dark one with a small fire once nearly dead
 *   (hurtSmoke.ts; the cut points balance.json column.hurt);
 * - each puff lit on the sun's side and shaded on the other (the sun's direction on the screen), lighter on top;
 * - each puff's soft shadow on the ground, cast away from the sun;
 * - **signal smoke**: a coloured stream from a smoke pot (the player's position, commandPost.ts), rising slowly and
 *   leaning far downwind, so the place is found from kilometres off.
 *
 * Puffs are quads turned to the camera, a soft round with a ragged edge from noise; placed by a hash of their source so
 * the same smoke is the same every frame. A loose puff marked `shaped` (the anti-aircraft's spurts and flak, aaReach.ts)
 * is one of the puff atlas's shapes instead (smokeAtlas.ts), its shape, turn and stretch its seed's: a ring of them
 * read as the same round stamped over and over (the owner, 2026-12-14).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, cos, float, fract, mx_noise_float, positionView, select, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { BurstPose, UnitPose } from '../view';
import { facingOf, putFacing, putFlat } from '../facing';
import { softAgainstScene } from './explosions/gpuFx';
import { set4, uploadUsed } from '../uploadUsed';
import { DECK_FIRE, deckAt, HURT_CUTS, layHurtStream, type HurtCuts } from './hurtSmoke';
import { COLUMN_LOOK, DUST, EMBER, FIRE, HOT_FOOT, SCREEN, SIGNAL, WIND } from './smokeTuning';
import type { LoosePuff, Screen, Signal } from './smokeTypes';
import { handLights, newLightSlots } from './fireLights';
import { sineHash } from '../hash';
import { SMOKE_SHAPES, smokeAtlas } from './smokeAtlas';
import type { HeightFn } from '../types';

export type { LoosePuff, Signal } from './smokeTypes';

/** A shaped puff's coverage over its atlas texel's: the atlas's shapes cover two thirds of what the soft round did,
 * and a spurt seen less clearly would draw the anti-aircraft's reach less clearly (aaReach.ts). */
const SHAPED_GAIN = 1.5;
/** The most puffs drawn at once. */
const MAX = 4000;

/** `w` (0–1) eased in and out: a light's fade. */
const smoothstepOf = (w: number) => w * w * (3 - 2 * w);

/** The smoke layer: added to `scene`, updated each frame; `sun` the scene's sun (its direction lights the puffs);
 * `cuts` when a hurt enemy vehicle smokes and burns (balance.json column.hurt: hurtSmoke.ts). */
export function createSmoke(scene: THREE.Scene, heightAt: HeightFn, sun?: THREE.DirectionalLight, cuts: HurtCuts = HURT_CUTS) {
  const geometry = new THREE.PlaneGeometry(1, 1), life = new Float32Array(MAX), seed = new Float32Array(MAX), tint = new Float32Array(MAX * 4), shaped = new Float32Array(MAX);
  geometry.setAttribute('aLife', new THREE.InstancedBufferAttribute(life, 1));
  geometry.setAttribute('aShaped', new THREE.InstancedBufferAttribute(shaped, 1));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4));
  // The sun's direction on the screen (its right and up), set each frame.
  const sunScreen = uniform(new THREE.Vector2(0.3, 0.9));
  // (Each puff's ragged edge turned with the sun on the screen, so it turns with the world as the camera goes round:
  // left in the quad's own frame it stood still on the screen while the ground turned, and the eye read the smoke
  // turning the other way, the owner, 2026-11-30.)
  const sunTurn = uniform(0);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const t = attribute<'float'>('aLife', 'float'), sd = attribute<'float'>('aSeed', 'float'), tn = attribute<'vec4'>('aTint', 'vec4');
  const d = uv().sub(0.5).mul(2), c = cos(sunTurn), sn = sin(sunTurn), dw = vec2(d.x.mul(c).add(d.y.mul(sn)), d.y.mul(c).sub(d.x.mul(sn)));
  const r = d.length().add(mx_noise_float(vec3(dw.mul(2.2), sd.mul(31))).mul(0.28));
  const atlas = smokeAtlas(), round = float(1).sub(smoothstep(0.35, 1, r));
  // (A shaped puff: its shape, turn and stretch across from its seed, turned with the sun as the round's noise is; it
  // thins from its thinnest grain as it fades, not evenly.)
  const variant = fract(sd.mul(5.17)).mul(SMOKE_SHAPES.n).floor(), turnBy = sunTurn.add(fract(sd.mul(3.71)).mul(Math.PI * 2)), ct = cos(turnBy), st = sin(turnBy);
  // (Stretched along its own x by up to 1.6, its area kept: as much smoke as the round it replaces.)
  const stretch = fract(sd.mul(7.3)).mul(0.6).add(1).sqrt();
  const q = vec2(d.x.mul(ct).add(d.y.mul(st)).div(stretch), d.y.mul(ct).sub(d.x.mul(st)).mul(stretch));
  const cell = texture(atlas, vec2(variant.mod(SMOKE_SHAPES.cols).add(q.x.mul(0.5).add(0.5)).div(SMOKE_SHAPES.cols), variant.div(SMOKE_SHAPES.cols).floor().add(float(0.5).sub(q.y.mul(0.5))).div(SMOKE_SHAPES.rows)));
  const cut = t.mul(0.6).sub(0.5), shape = select(attribute<'float'>('aShaped', 'float').greaterThan(0.5), cell.w.mul(SHAPED_GAIN).min(1).mul(cell.x.smoothstep(cut, cut.add(0.4))), round);
  // Lit on the sun's side, shaded on the other; a little lighter on top (the sky's light).
  const lit = d.dot(vec2(sunScreen.x, sunScreen.y)).mul(0.45).add(1).mul(d.y.mul(0.15).add(1));
  material.colorNode = vec3(tn.x, tn.y, tn.z).mul(lit).mul(t.mul(0.5).add(0.8));
  // Thick while fresh, thinning to nothing; soft and ragged at its edge (never over 1: a denser puff blended with more
  // than full opacity turns what is behind it to its negative, blue blobs at the black columns' feet).
  // (Faded where it meets what stands behind it, over 3 m: a puff cut by a wood or a roof showed a hard, stepped edge.)
  material.opacityNode = shape.mul(float(1).sub(t).pow(1.3)).mul(smoothstep(0, 0.04, t)).mul(tn.w).min(1).mul(softAgainstScene(positionView.z.negate(), float(12)));
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  // Their shadows: the same puffs laid flat on the ground, soft and faint, cast away from the sun.
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shade = new Float32Array(MAX);
  flat.setAttribute('aShade', new THREE.InstancedBufferAttribute(shade, 1));
  const shadowMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shadowMaterial.opacityNode = float(1).sub(smoothstep(0.2, 1, uv().sub(0.5).mul(2).length())).mul(attribute<'float'>('aShade', 'float'));
  const shadows = new THREE.InstancedMesh(flat, shadowMaterial, MAX);
  // The fire's glow at a wreck's foot: added light, flickering.
  const glowGeometry = new THREE.PlaneGeometry(1, 1), glowAmt = new Float32Array(64);
  glowGeometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glowAmt, 1));
  const glowMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  glowMaterial.colorNode = vec3(1, 0.45, 0.12).mul(float(1).sub(smoothstep(0, 1, uv().sub(0.5).mul(2).length())).pow(1.6)).mul(attribute<'float'>('aGlow', 'float').mul(2.2));
  const glows = new THREE.InstancedMesh(glowGeometry, glowMaterial, 64);
  for (const o of [mesh, shadows, glows]) { o.frustumCulled = false; o.castShadow = o.receiveShadow = false; o.count = 0; }
  mesh.renderOrder = 5;
  glows.renderOrder = 6;
  const lights = Array.from({ length: FIRE.lights }, () => { const l = new THREE.PointLight(FIRE.light, 0, FIRE.reach, 2); l.castShadow = false; return l; });
  scene.add(mesh, shadows, glows, ...lights);
  let lightCount: number = FIRE.lights, lastTime = -1;
  /** Which fire each light is on, its fade, and its fire's last heat (fireLights.ts: handed over, never popped). */
  const slots = newLightSlots(FIRE.lights), onFire = new Int32Array(FIRE.lights), slotHeat = new Float32Array(FIRE.lights);
  /** When each wreck was first seen knocked out (its fire's start), s. */
  const burning = new Map<string, number>();
  const deck = [0, 0], m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), sunDir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  let n = 0;
  /** The camera's turn this frame (facing.ts: each puff's matrix written in numbers, not composed). */
  const turn = new Float64Array(9), puffs = mesh.instanceMatrix.array as Float32Array, shadowAt = shadows.instanceMatrix.array as Float32Array;
  /** Adds a puff: at (x, y, z), `size` m, its life share `f`, its colour and density, its seed (turned by `turn`). */
  const puff = (x: number, y: number, z: number, size: number, f: number, c: readonly number[], density: number, puffSeed: number, ground: number, isShaped = false) => {
    // (A life share outside [0, 1) is no puff: past 1 its opacity's (1 - f) ** 1.3 is NaN on the GPU, and it drew as a
    // hard white square, the AA's dust spurts at their last frames.)
    if (n >= MAX || !(f >= 0 && f < 1)) return;
    putFacing(puffs, n, turn, x, z, -y, size);
    life[n] = f;
    seed[n] = puffSeed;
    shaped[n] = isShaped ? 1 : 0;
    set4(tint, n * 4, c[0]!, c[1]!, c[2]!, density);
    // Its shadow: on the ground under it, moved away from the sun by its height.
    const h = Math.max(0, z - ground), k = sunDir.y > 0.1 ? h / sunDir.y : 0;
    const gx = x - sunDir.x * k, gy = y + sunDir.z * k;
    putFlat(shadowAt, n, gx, heightAt(gx, gy) + 0.3, -gy, size * 1.2, 1);
    shade[n] = density * 0.22 * (1 - f) * Math.min(1, 40 / (h + 20));
    n++;
  };
  /** A hurt enemy vehicle's stream (hurtSmoke.ts), left behind its deck as it drives, and, burning, its deck's fire
   * (a glow at `g`, and a light's place in `fires`); the glows' count after. */
  const hurt = (u: UnitPose, time: number, camera: THREE.Camera, g: number, fires: { x: number; y: number; z: number; heat: number; dist: number }[]) => {
    if (layHurtStream(u, time, cuts, heightAt, deck, puff) !== 'burning' || g >= 64) return g;
    deckAt(u, 0, deck);
    const key = u.x * 0.37 + u.y * 0.71, ground = heightAt(deck[0]!, deck[1]!), flick = 0.75 + 0.25 * Math.sin(time * 19 + key) * Math.sin(time * 8.1 + key * 2);
    m.compose(p.set(deck[0]!, ground + DECK_FIRE.lift, -deck[1]!), camera.quaternion, s.setScalar(DECK_FIRE.size * (1 + 0.3 * flick)));
    glows.setMatrixAt(g, m);
    glowAmt[g] = flick * DECK_FIRE.glow;
    fires.push({ x: deck[0]!, y: deck[1]!, z: ground + 3, heat: flick * DECK_FIRE.light, dist: camera.position.distanceTo(p) });
    return g + 1;
  };
  return {
    /** Forgets the last battle's trails and what it saw (a restart: the battle's clock back at its start, the same ids
     * again; kept, the last battle's points were drawn in the new one, a white tube across the sky). */
    restart() { burning.clear(); },
    /** The dust of every hit in `landed` younger than DUST.s at `time`, and the fire and smoke of every wreck in
     * `units`, each smoke pot's stream in `signals`, and the puffs `loose` as placed, turned to `camera`. */
    update(landed: readonly BurstPose[], time: number, camera: THREE.Camera, units: readonly UnitPose[] = [], signals: readonly Signal[] = [], loose: readonly LoosePuff[] = [], screens: readonly Screen[] = []) {
      n = 0;
      facingOf(camera.quaternion, turn);
      if (sun) sunDir.subVectors(sun.position, sun.target.position).normalize();
      else sunDir.set(-0.5, 0.75, 0.3).normalize();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      sunScreen.value.set(sunDir.dot(right), sunDir.dot(up)).normalize();
      sunTurn.value = Math.atan2(sunScreen.value.y, sunScreen.value.x);
      // Dust over each hit.
      for (let i = landed.length - 1; i >= 0; i--) {
        const hit = landed[i]!, age = time - hit.t;
        if (age < 0) continue;
        if (age > DUST.s) break;
        const ground = heightAt(hit.x, hit.y), key = hit.x * 0.37 + hit.y * 0.71 + hit.t;
        for (let k = 0; k < DUST.puffs; k++) {
          const a = age - sineHash(key, k) * 0.5;
          if (a < 0) continue;
          const f = Math.min(1, a / DUST.s), ox = (sineHash(key, k + 10) - 0.5) * hit.radius * 0.8, oy = (sineHash(key, k + 20) - 0.5) * hit.radius * 0.8;
          const rise = (DUST.rise / DUST.decay) * (1 - Math.exp(-DUST.decay * a));
          const size = hit.radius * (DUST.from + (DUST.to - DUST.from) * Math.sqrt(f)) * (0.8 + sineHash(key, k + 40) * 0.4);
          puff(hit.x + ox + WIND[0] * a * 0.5, hit.y + oy + WIND[1] * a * 0.5, ground + size * 0.35 + rise, size, f, DUST.colour, DUST.density, sineHash(key, k + 50), ground);
        }
      }
      // Each smoke pot's stream, leaning far downwind.
      // (A narrow foot widening with height; billows breaking its edge; each column its own lean, height and turn; thinning
      // into the haze at its top rather than ending in a cap.)
      for (const sg of signals) {
        const ground = heightAt(sg.x, sg.y) + (sg.z ?? 0), key = sg.x * 0.37 + sg.y * 0.71, big = sg.size ?? 1;
        const lean = COLUMN_LOOK.lean[0] + (COLUMN_LOOK.lean[1] - COLUMN_LOOK.lean[0]) * sineHash(key, 91);
        const tall = COLUMN_LOOK.tall[0] + (COLUMN_LOOK.tall[1] - COLUMN_LOOK.tall[0]) * sineHash(key, 92), life = SIGNAL.life * tall;
        const turn = (sineHash(key, 93) - 0.5) * 2 * COLUMN_LOOK.turn, c = Math.cos(turn), sn = Math.sin(turn);
        const wx = WIND[0] * c - WIND[1] * sn, wy = WIND[0] * sn + WIND[1] * c, wl = Math.hypot(wx, wy), side = [-wy / wl, wx / wl] as const;
        for (let k = 0; k < SIGNAL.puffs; k++) {
          const phase = (time / life + k / SIGNAL.puffs + sineHash(key, k) * 0.05) % 1, a = phase * life;
          const size = (SIGNAL.from + (SIGNAL.to - SIGNAL.from) * phase ** 0.7) * big * (0.7 + 0.6 * sineHash(key, k + 60));
          const rise = SIGNAL.rise * big * tall * a * (1 - phase * 0.35), drift = lean * a * 1.6;
          // Billows: each puff off the column's line sideways, the more the higher, slowly rolling.
          const off = size * COLUMN_LOOK.billow * Math.sin(sineHash(key, k + 70) * 6.283 + phase * 3);
          const isHot = sg.isBurning && phase < HOT_FOOT, colour = isHot ? EMBER : sg.colour;
          puff(sg.x + wx * drift + side[0] * off, sg.y + wy * drift + side[1] * off, ground + 1 + rise, size, phase, colour, SIGNAL.density * (sg.density ?? 1) * (1 - 0.55 * phase), sineHash(key, k + 50), ground);
        }
      }
      for (const l of loose) puff(l.x, l.y, l.z, l.size, l.f, l.colour, l.density, l.seed, heightAt(l.x, l.y), l.isShaped);
      // Each smoke screen (a BTR-80's): a low, wide white-grey bank over its whole radius, not a column: billowing up
      // in its first seconds, drifting a little downwind, thinning away before it ends.
      for (const c of screens) {
        if (time < c.t || time > c.until) continue;
        const age = time - c.t, rise = Math.min(1, age / SCREEN.buildS), left = Math.min(1, (c.until - time) / SCREEN.fadeS), key = c.x * 0.37 + c.y * 0.71;
        for (let k = 0; k < SCREEN.puffs; k++) {
          // (Spread over the disc by a sunflower's spiral, so the bank is even with no gaps; each puff rolling slowly.)
          const r = c.radius * Math.sqrt((k + 0.5) / SCREEN.puffs) * (0.55 + 0.45 * rise), a = k * 2.39996 + sineHash(key, k) * 0.4;
          const drift = Math.min(age, 25) * 0.25, x = c.x + Math.cos(a) * r + WIND[0] * drift, y = c.y + Math.sin(a) * r + WIND[1] * drift;
          const ground = heightAt(x, y), size = (SCREEN.from + (SCREEN.to - SCREEN.from) * rise) * (0.75 + 0.5 * sineHash(key, k + 30));
          const phase = (age / SCREEN.rollS + sineHash(key, k + 60)) % 1;
          puff(x, y, ground + size * 0.35 + SCREEN.high * rise * sineHash(key, k + 90), size, 0.15 + 0.5 * phase * (1 - left * 0.6), SCREEN.colour, SCREEN.density * left * rise, sineHash(key, k + 50), ground);
        }
      }
      // Each wreck's fire: its column, its glow, and the nearest wrecks' lights.
      const fires: { x: number; y: number; z: number; heat: number; dist: number }[] = [];
      let g = 0;
      for (const u of units) {
        if (u.health > 0) { g = hurt(u, time, camera, g, fires); continue; }
        if (!burning.has(u.id)) burning.set(u.id, time);
        const age = time - burning.get(u.id)!, heat = age < FIRE.s ? 1 : Math.max(0, 1 - (age - FIRE.s) / FIRE.fade);
        if (heat <= 0) continue;
        const ground = heightAt(u.x, u.y), key = u.x * 0.37 + u.y * 0.71;
        // A stream of puffs, each born in turn and rising for its life, the column leaning downwind.
        for (let k = 0; k < FIRE.puffs; k++) {
          const phase = (age / FIRE.life + k / FIRE.puffs + sineHash(key, k) * 0.05) % 1, a = phase * FIRE.life;
          const size = FIRE.from + (FIRE.to - FIRE.from) * Math.sqrt(phase), rise = FIRE.rise * a * (1 - phase * 0.35);
          puff(u.x + WIND[0] * a, u.y + WIND[1] * a, ground + 1.5 + rise, size, phase, FIRE.colour, FIRE.density * heat, sineHash(key, k + 50), ground);
        }
        if (age < FIRE.s && g < 64) {
          const flick = 0.75 + 0.25 * Math.sin(time * 17 + key) * Math.sin(time * 7.3 + key * 2);
          m.compose(p.set(u.x, ground + 1.6, -u.y), camera.quaternion, s.setScalar(5 + 1.5 * flick));
          glows.setMatrixAt(g, m);
          glowAmt[g++] = flick;
          fires.push({ x: u.x, y: u.y, z: ground + 2.5, heat: flick, dist: camera.position.distanceTo(p.set(u.x, ground, -u.y)) });
        }
      }
      // The fires at the burning smoke pots' feet, for as long as they stand.
      for (const sg of signals) {
        if (!sg.isBurning || g >= 64) continue;
        const ground = heightAt(sg.x, sg.y) + (sg.z ?? 0), key = sg.x * 0.37 + sg.y * 0.71, flick = 0.75 + 0.25 * Math.sin(time * 17 + key) * Math.sin(time * 7.3 + key * 2);
        m.compose(p.set(sg.x, ground + 2, -sg.y), camera.quaternion, s.setScalar((7 + 2 * flick) * (sg.size ?? 1)));
        glows.setMatrixAt(g, m);
        glowAmt[g++] = flick;
        fires.push({ x: sg.x, y: sg.y, z: ground + 3, heat: flick, dist: camera.position.distanceTo(p.set(sg.x, ground, -sg.y)) });
      }
      fires.sort((a, b) => a.dist - b.dist);
      // (A light without a fire is dark, not hidden: the scene's set of lights never changes in play, since a change
      // rebuilds every lit material's shader, a freeze of seconds. The lever too only darkens them, down to 1; at 0
      // they are hidden, as the low rungs' other changes rebuild the shaders anyway.)
      // (Faded by the wall clock, not the battle's: paused, the player still pans across the fires.)
      const now = performance.now() / 1000;
      handLights(slots, fires, lightCount, lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, now - lastTime)), onFire);
      lastTime = now;
      lights.forEach((l, k) => {
        const f = onFire[k]! >= 0 ? fires[onFire[k]!] : undefined;
        if (f) { slotHeat[k] = f.heat; l.position.set(f.x, f.z, -f.y); }
        l.intensity = FIRE.strength * slotHeat[k]! * smoothstepOf(slots[k]!.weight);
      });
      mesh.count = shadows.count = n;
      glows.count = g;
      // (Only the used puffs sent: uploadUsed.ts.)
      for (const o of [mesh, shadows]) uploadUsed(o.instanceMatrix, n);
      uploadUsed(glows.instanceMatrix, g);
      for (const name of ['aLife', 'aSeed', 'aTint', 'aShaped']) uploadUsed(geometry.getAttribute(name) as THREE.InstancedBufferAttribute, n);
      uploadUsed(flat.getAttribute('aShade') as THREE.InstancedBufferAttribute, n);
      uploadUsed(glowGeometry.getAttribute('aGlow') as THREE.InstancedBufferAttribute, g);
    },
    /** The picture's settings (src/render/core/quality.ts): how many fires light their surroundings, and whether
     * the puffs cast shadows on the ground. */
    setQuality(q: { lights: number; shadows: boolean }) { lightCount = Math.min(FIRE.lights, q.lights); lights.forEach(l => { l.visible = lightCount > 0; }); shadows.visible = q.shadows; },
    dispose() { scene.remove(mesh, shadows, glows, ...lights); for (const o of [geometry, flat, glowGeometry]) o.dispose(); for (const o of [material, shadowMaterial, glowMaterial]) o.dispose(); atlas.dispose(); },
  };
}
