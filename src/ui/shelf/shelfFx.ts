/**
 * The unit shelf's effects (a video game): the soft puffs a damaged unit's smoke, a flight's trail and a gun's shot are
 * made of, a jet's engine glow, a gun's muzzle flash and its dust rings, each made once a stand and placed each frame
 * from its slot's moments.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { painted, SHELF, standX } from './shelfScene';
import { BED } from './foamBed';
import { CUT } from './cutOut';
import { AIM, dustOf, ease, FIRE, flashOf, FLIGHT, flightPose, pose, type Pose } from './shelfMotion';
import type { Moving } from './unitParts';
import type { Slot } from './slotShow';

/** A damaged unit's smoke trail: its puffs, the source first, rising back and up (hidden until its unit is hurt; dressed
 * for its damage by smokeFor). */
const PUFFS = 9;
/** A puff's soft round (white, tinted by its material). */
let puffTexture: THREE.Texture | null = null;

/** A soft puff (white, tinted by its material): smoke, a flight's trail, a gun's shot. */
export function puffOf(): THREE.Sprite {
  puffTexture ??= painted(64, 64, g => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.85)'); gr.addColorStop(0.7, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture, transparent: true, depthWrite: false }));
}
/** A jet's engine glow: a warm puff added to the light behind it. */
export const glowOf = (): THREE.Sprite => { const g = puffOf(); g.material.blending = THREE.AdditiveBlending; g.material.color.set(0xff9a40); return g; };
/** A gun's muzzle flash: a white-hot core (over one: brighter than the lamp's light, the card's tone map rounds it). */
export const flashCoreOf = (): THREE.Sprite => { const g = puffOf(); g.material.blending = THREE.AdditiveBlending; g.material.color.setRGB(3, 2.6, 1.9); return g; };

/** The dust ring's soft band (white, tinted by its material): clear in the middle, thickest near its edge. */
let ringTexture: THREE.Texture | null = null;
/** The geometry of a flat ring, unit radius, lying on the shelf (facing up). */
let ringPlane: THREE.PlaneGeometry | null = null;
/** A gun's shot's dust ring: a flat soft band blown out over its stand's base or the shelf round it (hidden). */
export function dustRingOf(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  ringTexture ??= painted(128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 63); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.05)'); gr.addColorStop(0.78, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  ringPlane ??= new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringPlane, new THREE.MeshBasicMaterial({ map: ringTexture, color: DUST, transparent: true, depthWrite: false }));
  ring.visible = false;
  return ring;
}
/** A gun's shot's flash and dust: the flash's core and glow, the rings on its base and on the shelf. */
export interface Fire { core: THREE.Sprite; glow: THREE.Sprite; rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] }
export const fireOf = (): Fire => { const glow = glowOf(); glow.material.color.set(0xffa040); const f = { core: flashCoreOf(), glow, rings: [dustRingOf(), dustRingOf()] }; f.core.visible = f.glow.visible = false; return f; };

/** A trail's puffs. */
const TRAIL = 8;
/** A trail's puffs, hidden: a flight's trail or a gun's shot. */
export function trailOf(): THREE.Group {
  const g = new THREE.Group();
  for (let j = 0; j < TRAIL; j++) { const p = puffOf(); p.material.color.set(0xd6d2c8); g.add(p); }
  g.visible = false;
  return g;
}

/** A soft smoke trail (hidden until its unit is damaged). */
export function smokeOf(): THREE.Group {
  const g = new THREE.Group();
  for (let j = 0; j < PUFFS; j++) {
    const p = puffOf();
    // (Drifting back and a little up from the source, a little off the line each: a trail, not a column; low, so it
    // stays inside the shelf's picture.)
    p.position.set(-0.024 * j, 0.009 * j + 0.003 * Math.sin(j * 2.1), -0.012 * j + 0.004 * Math.cos(j * 1.7));
    g.add(p);
  }
  g.visible = false;
  return g;
}

/** The smoke for damage `d` (0 to 1): light damage a thin light-grey trail; at half the hit points or worse, dense dark
 * grey, thick at the source and thinning as it rises, a black gout now and then (`gout`, the puff that is black now, or
 * -1). */
const SMOKE = { light: new THREE.Color(0xa8a49a), dark: new THREE.Color(0x38362f), black: new THREE.Color(0x121110) } as const;
export function smokeFor(trail: THREE.Group, d: number, gout: number): void {
  const k = Math.min(1, Math.max(0, (d - 0.2) / 0.3));
  trail.children.forEach((o, j) => {
    const p = o as THREE.Sprite, m = p.material, fade = 1 - j / (PUFFS + 1), isGout = j === gout;
    m.color.copy(SMOKE.light).lerp(SMOKE.dark, k);
    if (isGout) m.color.copy(SMOKE.black);
    m.opacity = (isGout ? 0.95 : 0.55 + 0.4 * k) * fade;
    p.scale.setScalar((0.018 + j * (0.005 + 0.005 * k)) * (0.8 + 0.6 * k) * (isGout ? 1.3 : 1));
  });
}

/** The most smoke trails a damaged unit trails (its model's first smoke points: an engine each). */
export const SMOKES = 2;

/** The trail's pose written each frame (never one made a frame). */
const TRAIL_POSE: Pose = pose();
/** A flight's trail and a gun's shot: light and darker grey. */
const TRAIL_SMOKE = 0xd6d2c8, GUN_SMOKE = 0x66625b;
/** A gun's shot's dust: the shelf's dust, a pale warm tan. */
const DUST = 0xc2b393;
/** A spare vector for the frame's sums (a gun's kick's too, slotShow.ts aimGun). */
export const V = new THREE.Vector3();
/** A spare vector for the frame's sums: the bore's way out (boreOf). */
const BORE = new THREE.Vector3();

/** Slot `s`'s trail (stand `k`, its seat `seat` high) at `now`: a flight's behind it, a gun's shot's puff at its
 * muzzle, else hidden. */
export function trailFor(s: Slot, k: number, seat: number, now: number): void {
  const m = s.m, tr = s.trail, age = now - m.firedAt;
  tr.visible = !!m.flight || (s.isGun && !!s.parts.muzzle && age < AIM.puffS);
  if (!tr.visible) return;
  if (m.flight) {
    const tt = now - m.flightAt, fade = m.flight === 'launch' ? ease((tt - 0.25) / 0.25) : 1 - ease((tt - FLIGHT.returnS + 0.45) / 0.4);
    tr.children.forEach((o, j) => {
      const q = o as THREE.Sprite, at = tt - (j + 1) * FLIGHT.trailS;
      q.visible = at > 0;
      if (!q.visible) return;
      flightPose(m.flight!, at, TRAIL_POSE);
      q.position.set(standX(k) + TRAIL_POSE.x, seat + TRAIL_POSE.y, CUT.z + TRAIL_POSE.z);
      q.material.color.set(TRAIL_SMOKE); q.material.opacity = 0.75 * (1 - j / (TRAIL + 2)) * fade; q.scale.setScalar(0.016 + 0.006 * j);
    });
    return;
  }
  boreOf(s.parts);
  const g = age / AIM.puffS, out = 1 - (1 - g) ** 5;
  tr.children.forEach((o, j) => {
    const q = o as THREE.Sprite, f = j / (TRAIL - 1);
    // (Blown out along the bore, the farther puffs farther and later grown, then drifting along the shelf and thinning.)
    q.visible = true;
    const size = (FIRE.puffFrom + (FIRE.puffTo - FIRE.puffFrom) * out) * (0.7 + 0.6 * f);
    q.position.copy(V).addScaledVector(BORE, FIRE.ahead * out * (0.25 + f));
    q.position.x -= FIRE.drift * g * (0.3 + f); q.position.y -= FIRE.hang * size;
    q.material.color.set(GUN_SMOKE); q.material.opacity = (1 - g) ** 1.2 * (1 - f * 0.35) * Math.min(1, age * 30);
    q.scale.setScalar(size);
  });
}

/** Moving parts `r`'s muzzle where it is this frame (into V) and its bore's way out (into BORE, unit). */
function boreOf(r: Moving): void {
  r.muzzle!.getWorldPosition(V);
  (r.slide ?? r.gun ?? r.muzzle!).getWorldPosition(BORE);
  BORE.subVectors(V, BORE);
  if (BORE.lengthSq() < 1e-12) BORE.set(0, 0, 1); else BORE.normalize();
}

/** Slot `s`'s shot (stand `k`) at `now`: the flash at its muzzle, the dust ring blown over its base and onto the shelf
 * round it; all hidden when it has not just fired. */
export function fireFor(s: Slot, k: number, now: number): void {
  const f = s.fire, age = now - s.m.firedAt, flash = s.isGun && s.parts.muzzle && s.unit?.visible ? flashOf(age) : 0, dust = s.isGun && s.unit?.visible ? dustOf(age) : { out: 0, thick: 0 };
  f.core.visible = f.glow.visible = flash > 0;
  if (flash > 0) {
    boreOf(s.parts);
    const size = FIRE.flashTo + (FIRE.flashFrom - FIRE.flashTo) * flash;
    f.core.position.copy(V).addScaledVector(BORE, size * 0.35); f.core.scale.setScalar(size); f.core.material.opacity = flash;
    f.glow.position.copy(V).addScaledVector(BORE, size * 0.6); f.glow.scale.setScalar(size * FIRE.glow); f.glow.material.opacity = 0.8 * flash;
  }
  f.rings.forEach((r, j) => {
    r.visible = dust.thick > 0.01;
    if (!r.visible) return;
    const [from, to] = j === 0 ? FIRE.base : FIRE.shelf, rad = SHELF.base * (from + (to - from) * dust.out);
    r.position.set(standX(k), (j === 0 ? BED.floor : BED.top) + FIRE.dustY, CUT.z);
    r.scale.setScalar(rad); r.material.opacity = (j === 0 ? 0.85 : 0.6) * dust.thick;
  });
}

/** Slot `s`'s engines glowing at its smoke points while a jet flies (no propeller or rotor to turn), at `now`. */
export function glowFor(s: Slot, now: number): void {
  const m = s.m, k = s.isGun || s.parts.spin.length || !s.unit?.visible ? 0 : m.flight ? 1 : ease(m.hold);
  s.glow.forEach((g, j) => {
    const at = s.points[j];
    g.visible = k > 0 && !!at;
    if (!g.visible) return;
    at!.getWorldPosition(g.position);
    g.material.opacity = 0.75 * k * (0.85 + 0.15 * Math.sin(now * 31 + j * 2)); g.scale.setScalar(0.026);
  });
}
