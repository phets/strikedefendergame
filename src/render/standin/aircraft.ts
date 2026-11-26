/**
 * The stand-in's aircraft (until the engine track's models): each a flat arrowhead at its true height on its heading,
 * larger than life so it reads from far off (balance before realism), with a thin line straight down to its spot on
 * the ground and its shadow there, so low and high read at a glance. Blue-grey unhurt, darkening as it loses hit points;
 * one shot down is drawn falling (the page hands it in with its health 0).
 *
 * @module
 */
import * as THREE from 'three/webgpu';

/** An aircraft as the picture is handed it: where (m; z its true height above sea level), its heading (rad, clockwise
 * from north), the ground under it (m), its hit points left as a share. */
export interface AircraftPose { id: string; x: number; y: number; z: number; ground: number; heading: number; health: number;
  /** The asset it is (Flight.asset), when known: the aircraft's window finds its own by it. */
  asset?: string;
  /** Its 3D model's id (its roster row's `model`: a10, f16, f111, b52, f4g, ah1), when known; the picture draws its
   * model by it, a stand-in while it has none. */
  model?: string;
  /** Its bank, rad (right wing down positive), as the rules fly it (src/rules/air.ts flightPose): the model rolls into
   * its break. */
  bank?: number;
  /** Dispensing flares, for show (no rule effect): near the anti-aircraft's reach on the way in, and through its break. */
  flares?: boolean }

/** The most aircraft drawn at once. */
const MAX = 16;

/** An aircraft's type: its asset's template id (`viper` for `viper-4`), '' when unknown. */
export const aircraftType = (asset?: string): string => asset?.split('-')[0] ?? '';

/** The stand-in arrowhead's colour by type, until each has its model (3D MODELS): each told apart at a glance. */
const TINT: Record<string, number> = { hog: 0xc9d6e6, viper: 0x9fd0ff, pig: 0xb7c98a, buff: 0xf2f2f2, weasel: 0xffb35a, cobra: 0xd8f06a };
/** The stand-in's size on the screen by type, a share of its usual (the B-52 larger, the helicopter smaller). */
const SIZE: Record<string, number> = { buff: 1.6, cobra: 0.7 };
/** The arrowhead's length and span, m (faked larger than life, as the vehicles are). */
const LENGTH = 140, SPAN = 120;
/** The least length it is drawn on screen, px: an aircraft is never compared with a hit's area, so a floor on screen
 * is honest here. */
const LEAST_PX = 30;
/** The most it is drawn on screen, px (the lead: passing near the camera it filled a quarter of the frame and hid the
 * target). */
const MOST_PX = 60;

/** The aircraft layer: added to a scene (on camera layer `layer`; the arrowhead itself only where `arrow` says, for all
 * or by aircraft), updated each frame. */
export function aircraftLayer(scene: THREE.Scene, layer = 0, arrow: boolean | ((a: AircraftPose) => boolean) = true) {
  // An arrowhead pointing to −z (north at heading 0), flat in the horizontal plane, both faces drawn.
  const shape = new THREE.Shape([new THREE.Vector2(0, -LENGTH / 2), new THREE.Vector2(SPAN / 2, LENGTH / 2), new THREE.Vector2(0, LENGTH / 4), new THREE.Vector2(-SPAN / 2, LENGTH / 2)]);
  const geo = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
  const planes = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), MAX);
  planes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  // The drop line: a thin upright box from the ground to the aircraft, scaled to the height each frame.
  const drops = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xdfe9f5, transparent: true, opacity: 0.45 }), MAX);
  // Its shadow: the same arrowhead flat on the ground under it, dark.
  const shadows = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6 }), MAX);
  planes.frustumCulled = false; drops.frustumCulled = false; shadows.frustumCulled = false;
  for (const o of [planes, drops, shadows]) o.layers.set(layer);
  // (Without the arrowhead where a model flies in its place: the drop line and the shadow kept.)
  planes.visible = arrow !== false;
  const isArrow = typeof arrow === 'function' ? arrow : () => arrow;
  scene.add(planes, drops, shadows);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const unhurt = new THREE.Color(), hurt = new THREE.Color(0x3a3a40), c = new THREE.Color();
  return {
    /** Draws `aircraft`; `perPx(p)` is the metres a pixel covers there (the drop line keeps a pixel or two); `groundAt`,
     * if given, the drawn ground's height under it (the look view's, not the rules' `ground`). */
    update(aircraft: readonly AircraftPose[], perPx: (x: number, y: number, z: number) => number, groundAt?: (x: number, y: number) => number) {
      const n = Math.min(MAX, aircraft.length);
      for (let k = 0; k < n; k++) {
        const a = aircraft[k]!, ground = groundAt ? groundAt(a.x, a.y) : a.ground;
        q.setFromEuler(e.set(0, -a.heading, 0));
        const type = aircraftType(a.asset), size = SIZE[type] ?? 1;
        const mpp = perPx(a.x, a.y, a.z), k1 = size * Math.min(Math.max(1, (LEAST_PX * mpp) / LENGTH), (MOST_PX * mpp) / LENGTH);
        // (An aircraft a model draws: no arrowhead, its instance shrunk away.)
        const shown = isArrow(a) ? k1 : 0;
        m.compose(p.set(a.x, a.z, -a.y), q, sc.set(shown, shown, shown));
        planes.setMatrixAt(k, m);
        m.compose(p.set(a.x, ground + 1.2, -a.y), q, sc.set(k1, 1, k1));
        shadows.setMatrixAt(k, m);
        planes.setColorAt(k, c.copy(hurt).lerp(unhurt.setHex(TINT[type] ?? TINT.hog!), Math.max(0, a.health)));
        const w = 1.5 * perPx(a.x, a.y, ground);
        m.compose(p.set(a.x, ground, -a.y), q.identity(), sc.set(w, Math.max(1, a.z - ground), w));
        drops.setMatrixAt(k, m);
      }
      planes.count = n; drops.count = n; shadows.count = n;
      planes.instanceMatrix.needsUpdate = true; drops.instanceMatrix.needsUpdate = true; shadows.instanceMatrix.needsUpdate = true;
      if (planes.instanceColor) planes.instanceColor.needsUpdate = true;
    },
    dispose() { for (const o of [planes, drops, shadows]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } },
  };
}
