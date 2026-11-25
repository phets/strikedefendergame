/**
 * A marker standing above each running vehicle, in the world (the lead after the owner's "The units are very hard to
 * spot, they need to be highlighted": find every enemy within a second at 300 and at 1,500 m): a thin pin from the
 * vehicle up to a small glyph of its type (a tank, an anti-aircraft gun, a missile launcher, a carrier), the glyph a
 * constant size on the screen, the pin at least PIN_MIN m tall so the glyph clears roofs and crowns; in the highlight's
 * colours (lookUnits.ts HIGHLIGHT: signal red, the anti-aircraft vehicles amber); casting no shadow; fading only once the
 * vehicle itself is drawn larger than the glyph.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, texture, uv, vec2 } from 'three/tsl';
import type { UnitPose } from '../view';
import { HIGHLIGHT } from './lookUnits';

/** The most markers drawn at once. */
const MAX = 400;
/** The glyph's size on the screen, px; the pin's least height in px and in metres, and its width, px. */
const GLYPH_PX = 26, PIN_PX = 56, PIN_MIN = 30, PIN_WIDTH_PX = 2;
/** The vehicle's drawn length per metre of body radius (lookUnits.ts). */
const LENGTH_PER_BODY = 1.75;
/** The glyphs in the atlas, in order. */
export const GLYPHS = ['tank', 'gun', 'launcher', 'carrier'] as const;

/** A vehicle type's glyph (the balance table's types: the T-72 a tank, the ZSU-23-4 a gun, the SA-9 a launcher; any
 * other a carrier). */
export const glyphOf = (type: string): number => (type.startsWith('t') ? 0 : type.startsWith('zsu') ? 1 : type.startsWith('sa') ? 2 : 3);

/** The glyphs drawn white on a dark outline, one 64 px cell each, in a row. */
function atlas(): THREE.CanvasTexture {
  const S = 64, cv = document.createElement('canvas');
  cv.width = S * GLYPHS.length;
  cv.height = S;
  const g = cv.getContext('2d')!;
  const draw = (k: number, shape: (g: CanvasRenderingContext2D) => void) => {
    g.save();
    g.translate(k * S + S / 2, S / 2);
    g.lineJoin = g.lineCap = 'round';
    // A dark outline first, then the white glyph over it.
    for (const [stroke, width] of [['rgba(10,10,10,0.9)', 11], ['#ffffff', 5]] as const) {
      g.strokeStyle = stroke;
      g.fillStyle = stroke;
      g.lineWidth = width;
      g.beginPath();
      shape(g);
      g.stroke();
    }
    g.restore();
  };
  // A tank: hull, turret, gun.
  draw(0, g => { g.rect(-20, -6, 40, 18); g.moveTo(-6, -6); g.arc(-2, -6, 8, Math.PI, 0); g.moveTo(6, -10); g.lineTo(24, -16); });
  // An anti-aircraft gun: hull and two barrels raised.
  draw(1, g => { g.rect(-20, 2, 40, 14); g.moveTo(-6, 2); g.lineTo(10, -22); g.moveTo(2, 2); g.lineTo(18, -22); });
  // A missile launcher: hull and a raised rail with its missile.
  draw(2, g => { g.rect(-20, 4, 40, 12); g.moveTo(-10, 4); g.lineTo(14, -18); g.moveTo(8, -14); g.lineTo(20, -24); });
  // A carrier: a long hull on wheels.
  draw(3, g => { g.rect(-22, -6, 44, 14); g.moveTo(-12, 16); g.arc(-14, 14, 3, 0, Math.PI * 2); g.moveTo(16, 16); g.arc(14, 14, 3, 0, Math.PI * 2); });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The markers layer: added to `scene`, updated each frame. */
export function unitMarkers(scene: THREE.Scene, heightAt: (x: number, y: number) => number, isAntiAir: (type: string) => boolean) {
  const tex = atlas();
  // The glyph: a quad turned to the camera, its cell of the atlas, tinted by its colour (the white parts; the outline
  // stays dark).
  const glyphGeo = new THREE.PlaneGeometry(1, 1), glyphIdx = new Float32Array(MAX), fade = new Float32Array(MAX);
  glyphGeo.setAttribute('aGlyph', new THREE.InstancedBufferAttribute(glyphIdx, 1));
  glyphGeo.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
  const cell = vec2(uv().x.add(attribute<'float'>('aGlyph', 'float')).div(GLYPHS.length), uv().y), px = texture(tex, cell);
  const glyphMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  glyphMat.colorNode = px.rgb;
  glyphMat.opacityNode = px.a.mul(attribute<'float'>('aFade', 'float'));
  const glyphs = new THREE.InstancedMesh(glyphGeo, glyphMat, MAX);
  // The pin: a thin quad standing from the vehicle to the glyph, turned about the vertical to the camera.
  const pinGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  pinGeo.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
  const pinMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  pinMat.opacityNode = attribute<'float'>('aFade', 'float').mul(0.9);
  const pins = new THREE.InstancedMesh(pinGeo, pinMat, MAX);
  for (const o of [glyphs, pins]) {
    o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    o.frustumCulled = false;
    o.castShadow = o.receiveShadow = false;
    o.count = 0;
    o.renderOrder = 20;
  }
  scene.add(pins, glyphs);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  return {
    /** Places the markers of `units` for `camera`; `perPx(x, y, z)` the metres a pixel covers there. */
    update(units: readonly UnitPose[], camera: THREE.Camera, perPx: (x: number, y: number, z: number) => number) {
      let n = 0;
      for (const u of units) {
        if (u.health <= 0 || n >= MAX) continue;
        const z = heightAt(u.x, u.y), mpp = perPx(u.x, u.y, z), vehiclePx = (LENGTH_PER_BODY * u.body) / mpp;
        // Fading only once the vehicle is drawn larger than the glyph (gone at three times it).
        const f = 1 - Math.min(1, Math.max(0, (vehiclePx - GLYPH_PX * 1.5) / (GLYPH_PX * 1.5)));
        if (f <= 0) continue;
        c.copy(isAntiAir(u.type) ? HIGHLIGHT.antiAir : HIGHLIGHT.enemy);
        const top = Math.max(PIN_MIN, PIN_PX * mpp), size = GLYPH_PX * mpp;
        m.compose(p.set(u.x, z + top + size / 2, -u.y), q.copy(camera.quaternion), s.set(size, size, size));
        glyphs.setMatrixAt(n, m);
        glyphs.setColorAt(n, c);
        m.compose(p.set(u.x, z + 1, -u.y), q.setFromAxisAngle(up, Math.atan2(camera.position.x - u.x, camera.position.z + u.y)), s.set(PIN_WIDTH_PX * mpp, top - 1, 1));
        pins.setMatrixAt(n, m);
        pins.setColorAt(n, c);
        glyphIdx[n] = glyphOf(u.type);
        fade[n] = f;
        n++;
      }
      for (const o of [glyphs, pins]) {
        o.count = n;
        o.instanceMatrix.needsUpdate = true;
        if (o.instanceColor) o.instanceColor.needsUpdate = true;
      }
      (glyphGeo.getAttribute('aGlyph') as THREE.InstancedBufferAttribute).needsUpdate = true;
      (glyphGeo.getAttribute('aFade') as THREE.InstancedBufferAttribute).needsUpdate = true;
      (pinGeo.getAttribute('aFade') as THREE.InstancedBufferAttribute).needsUpdate = true;
    },
    dispose() { for (const o of [glyphs, pins]) { scene.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } tex.dispose(); },
  };
}
