/**
 * The battle lit by the map room's overhead projector alone (in the strike video game; the owner, 2026-12-14: "the
 * battle view with the terrain lit just by the projector's light", "At the mission selection screen the whole map fits
 * in the projector's beam. It should continue to do so in the battle view", "Yes, build switch"; the switch,
 * src/ui/projectorLight.ts).
 *
 * - **The beam** is the chooser's (src/ui/table/room.ts `chooserBeam`), thrown over the world at its scale: the lens
 *   two map widths over the map's middle, a little toward the viewer, the light's picture (the lamp-and-lens falloff,
 *   the Fresnel's cut corners, the faint blue rim: `projector.ts paintLight`'s, worked out in the shader, no texture)
 *   read where each point's ray from the lens meets the map, and cut to the map (the relief's cut: nothing lit beyond
 *   it, the room dark).
 * - **The light is the sun's**: its colour a node, `mix(day, beam, on)`, always there (a uniform switches it: no shader
 *   is built again); while on it shines from the lens down onto the view's middle, so its cascades (or the static sun's
 *   map) throw the projector's shadows, fitted to the view as the sun's are: almost straight down, a few degrees out
 *   from the map's middle.
 * - **Off while on:** the sky's fill (the hemisphere's), the sky, the depth haze (depthHaze.ts `HAZE_SHARE`); the
 *   room's dark behind the map. The battle's own lights (the fires) stay.
 *
 * Nothing is made per frame; the switch costs no shader build.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, float, length, max, mix, positionWorld, renderGroup, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { chooserBeam } from '../../ui/table/room';
import { HAZE_SHARE } from './depthHaze';

/** The room's lamp (room.ts): its colour and strength (no fall-off with distance), and the room's dark. */
const LAMP = { color: 0xfff6ea, power: 8, dark: 0x07080a } as const;
/** The light's picture (projector.ts paintLight), in shares of the frame from its middle: the frame's inset edge, the
 * cut corners' line (|x| + |y|), the edge's softness, the falloff's middle (toward the viewer) and reach, the rim's
 * width and strength. */
const PICTURE = { edge: 0.48, corners: 0.8544, soft: 0.004, middleZ: 0.04, reach: 0.7467, rim: 0.004, rimShare: 0.28 } as const;
/** The falloff's colours, sRGB 0–255, at its stops (0, 0.5, 0.82, 1 of its reach), and the rim's blue. */
const FALLOFF = [[255, 251, 240], [240, 236, 226], [196, 196, 198], [146, 148, 158]] as const, RIM = [120, 150, 255] as const;
/** How soft the map's cut is, m either side. */
const CUT_SOFT_M = 2;
/** How far from the view's middle the sun stands along its ray, m (daylight.ts's). */
const SUN_AWAY_M = 6000;

/** A box of the area's frame, m (x east, y north). */
interface Box { x0: number; y0: number; x1: number; y1: number }
/** The static sun's switch (staticSun.ts). */
interface StaticSun { light: THREE.DirectionalLight; isOn(): boolean; setOn(on: boolean): void }

const linear = (c: readonly number[]) => vec3(...(c.map(v => (v / 255) ** 2.2) as [number, number, number]));
const toLens = new THREE.Vector3(), focus = new THREE.Vector3();

/** The beam's uniforms: on (0 or 1), the lens's place, the frame (middle x, z and half sizes, three's frame), the
 * map's level, the map's cut (x0, y0, x1, y1, the area's frame). All in the render's group, as three's own light
 * uniforms are: in an object's own (the default) a material built behind the table kept the values it was built with,
 * and the switch never reached it (room's projector.ts found the same). */
function beamUniforms() {
  return { on: uniform(0).setGroup(renderGroup), lens: uniform(new THREE.Vector3()).setGroup(renderGroup), frame: uniform(new THREE.Vector4()).setGroup(renderGroup), mapY: uniform(0).setGroup(renderGroup), cut: uniform(new THREE.Vector4()).setGroup(renderGroup) };
}

/** The light's picture at the shaded point under the beam `u`: its colour (linear, the lamp's strength in it), 0
 * outside the frame or the map's cut. */
function beamAt(u: ReturnType<typeof beamUniforms>): THREE.Node<'vec3'> {
  const { lens, frame, mapY, cut } = u;
  // (The point thrown down its ray from the lens onto the map's level, then the frame's shares from its middle.)
  const k = lens.y.sub(mapY).div(max(lens.y.sub(positionWorld.y), 1));
  const on = vec2(lens.x.add(positionWorld.x.sub(lens.x).mul(k)), lens.z.add(positionWorld.z.sub(lens.z).mul(k)));
  const p = on.sub(frame.xy).div(frame.zw.mul(2)), a = abs(p);
  const d = max(max(a.x, a.y).sub(PICTURE.edge), a.x.add(a.y).sub(PICTURE.corners).mul(Math.SQRT1_2));
  const inside = float(1).sub(smoothstep(-PICTURE.soft, PICTURE.soft, d));
  const t = length(p.sub(vec2(0, PICTURE.middleZ))).div(PICTURE.reach).min(1);
  const [c0, c1, c2, c3] = [linear(FALLOFF[0]), linear(FALLOFF[1]), linear(FALLOFF[2]), linear(FALLOFF[3])];
  const fall = mix(mix(mix(c0, c1, t.div(0.5).min(1)), c2, t.sub(0.5).div(0.32).clamp(0, 1)), c3, t.sub(0.82).div(0.18).clamp(0, 1));
  const lit = mix(fall, linear(RIM), float(1).sub(smoothstep(0, PICTURE.rim, abs(d))).mul(PICTURE.rimShare));
  // (Cut to the map: the area's frame is three's x and −z.)
  const east = positionWorld.x, north = positionWorld.z.negate();
  const within = (v: THREE.Node<'float'>, lo: THREE.Node<'float'>, hi: THREE.Node<'float'>) => smoothstep(lo.sub(CUT_SOFT_M), lo.add(CUT_SOFT_M), v).mul(float(1).sub(smoothstep(hi.sub(CUT_SOFT_M), hi.add(CUT_SOFT_M), v)));
  const inCut = within(east, cut.x, cut.z).mul(within(north, cut.y, cut.w));
  const lamp = new THREE.Color(LAMP.color).multiplyScalar(LAMP.power);
  return lit.mul(inside.mul(inCut)).mul(vec3(lamp.r, lamp.g, lamp.b));
}

/**
 * The projector's light over the battle's `scene`: its `sun` and the `still` sun (staticSun.ts) given its colour node,
 * the map's cut until the table hands one (`fallback`: the patch's box).
 */
export function createProjectorLamp(scene: THREE.Scene, sun: THREE.DirectionalLight, still: StaticSun, fallback: Box) {
  const u = beamUniforms(), { lens, frame, mapY, cut } = u;
  const beam = chooserBeam(), dark = new THREE.Color(LAMP.dark);
  /** Each light's colour node: its own colour by day (its colour times its strength, set each frame), the beam on. */
  const dress = (light: THREE.DirectionalLight) => {
    const day = uniform(new THREE.Color()).setGroup(renderGroup), set = () => { day.value.copy(light.color).multiplyScalar(light.intensity); };
    // (A node, never a Fn: as a Fn, the sun's (it has cascades) gave no light at all in a battle built behind the
    // table, its colour 0 whatever it was set to; the static sun's was fine.)
    (light as unknown as { colorNode: unknown }).colorNode = mix(day, beamAt(u), u.on);
    set();
    return set;
  };
  const dayOf = [dress(sun), dress(still.light)];
  let sky: THREE.Object3D | null = null;
  scene.traverse(o => { if (o instanceof SkyMesh) sky = o; });
  const hemis: THREE.HemisphereLight[] = [];
  scene.traverse(o => { if ((o as THREE.HemisphereLight).isHemisphereLight) hemis.push(o as THREE.HemisphereLight); });
  const was = { sun: new THREE.Vector3(), target: new THREE.Vector3(), hemis: hemis.map(() => 0), sky: true, background: null as THREE.Scene['background'] };
  let isOn = false, isStillAimed = false;
  // (The haze is the module's: a view freed while lit left it off.)
  HAZE_SHARE.value = 1;
  /** The beam laid over cut `c` (m, the area's frame) at ground height `groundY`. */
  const layOver = (c: Box, groundY: number) => {
    const w = c.x1 - c.x0, mx = (c.x0 + c.x1) / 2, mz = -(c.y0 + c.y1) / 2;
    lens.value.set(mx + beam.x * w, groundY + beam.up * w, mz + beam.z * w);
    frame.value.set(lens.value.x, lens.value.z, beam.hx * w, beam.hz * w);
    mapY.value = groundY;
    cut.value.set(c.x0, c.y0, c.x1, c.y1);
  };
  layOver(fallback, 0);
  /** The sun on the lens's ray down onto the view's middle (three's frame). */
  const aimAt = (at: THREE.Vector3) => {
    toLens.subVectors(lens.value, at).normalize();
    sun.target.position.copy(at); sun.position.copy(at).addScaledVector(toLens, SUN_AWAY_M);
  };
  /** On or off: the sun's light the beam's, the fills, the sky and the haze. */
  const turn = (on: boolean) => {
    isOn = on; u.on.value = on ? 1 : 0; isStillAimed = false; HAZE_SHARE.value = on ? 0 : 1;
    if (on) {
      was.sun.copy(sun.position); was.target.copy(sun.target.position); was.sky = sky?.visible ?? true; was.background = scene.background;
      hemis.forEach((h, k) => { was.hemis[k] = h.intensity; h.intensity = 0; });
      if (sky) sky.visible = false;
      scene.background = dark;
    } else {
      sun.position.copy(was.sun); sun.target.position.copy(was.target);
      hemis.forEach((h, k) => { h.intensity = was.hemis[k]!; });
      if (sky) sky.visible = was.sky;
      scene.background = was.background;
      if (still.isOn()) still.setOn(true);
    }
  };
  return {
    /** The map's cut the table laid the world into (relief.ts `cut`), at ground height `groundY`: the beam's. */
    setCut(c: Box, groundY: number) { layOver(c, groundY); },
    /** Whether the projector lights the scene now. */
    isOn: () => isOn,
    /** The frame's light: the projector's (`on`) aimed down onto the view's middle (`x`, `y` m, the area's frame, at
     * ground height `groundY`), or the day's. Switches only when `on` changes. */
    apply(on: boolean, x: number, y: number, groundY: number) {
      for (const day of dayOf) day();
      if (on !== isOn) turn(on);
      if (!on) return;
      // (With the static sun (the laptop's rungs), its one map thrown from the lens onto the map's middle, drawn once;
      // else the cascades follow the view, the light on the lens's ray down onto its middle.)
      if (!still.isOn()) { isStillAimed = false; aimAt(focus.set(x, groundY, -y)); return; }
      if (isStillAimed) return;
      isStillAimed = true;
      aimAt(focus.set(frame.value.x, mapY.value, frame.value.y));
      still.setOn(true);
    },
    /** Back to the day (the scene kept): before the table lays the world in, and when the view is freed. */
    toDay() { if (isOn) turn(false); },
  };
}
