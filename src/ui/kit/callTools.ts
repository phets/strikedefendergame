/**
 * The call's A to B as a tool on the table (the table-kit mock-ups `?calllook=dividers|band`, in the strike video
 * game; the owner's list of 2026-12-10, "Drafting Tools & Dividers", "Rubber Bands & Thumbtacks"):
 *
 * - **dividers:** a pair of brass dividers standing over the run, a steel needle point stuck in at A and at B, the two
 *   legs meeting in a knurled hinge over the run's middle, a small handle on top. Dividers, not calipers or a ruler:
 *   they are the navigator's tool for "this far, from here to there", they touch the map only at the two ends (the
 *   run's impact zone and its bullseyes stay clear under them), and they read at any length the run takes, where a
 *   ruler would lie across the very targets and float over the hills.
 * - **band:** a red-headed map pin pushed in at A and at B (tall enough to stand clear of the marks there), a red
 *   rubber band looped round both pins and stretched taut, riding over any rise between them; it twangs when the run's
 *   length changes. The run's own line, ticks and letters are not drawn under either tool (callMarks.ts).
 *
 * Both keep a least size on the screen (px over the metres a px at the run's middle).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { KIT, createRods, tautPoints, toThree, type P3 } from './kitParts';

/** The dividers: the hinge's height over the run's ends as a share of the run's length (least `leastM` m); the legs'
 * radius at the hinge, m and px, their taper to the needle; the needle's length as a share of the leg; the hinge's
 * radius and the handle's height, leg radii. */
const DIVIDERS = { rise: 0.34, leastM: 60, legM: 1.8, legPx: 7, taper: 0.45, needle: 0.1, hinge: 2.4, handle: 4.5 } as const;
/** The pins: the head's radius, m and px, the pin's height over the ground, head radii; the band's half width, m and
 * px, its twang's strength (m) and how long it rings (s). */
const BAND = { headM: 2.4, headPx: 7, rise: 2.6, bandM: 0.45, bandPx: 1.8, twangM: 2.5, ringS: 0.6 } as const;

/** A run on the ground: its A and B, m. */
interface Run { a: { x: number; y: number }; b: { x: number; y: number } }

/** The tool `look` in `props` over the ground `heightAt`; `draw(run, mpp, now)` each frame (`run` null: nothing
 * drawn; `mpp` the metres a px at the run's middle; `now` the page's s). */
export function createCallTool(look: 'dividers' | 'band', props: THREE.Group, heightAt: (x: number, y: number) => number) {
  // (Always shown, parked far under the ground while no run is drawn: its pipelines are made with the battle's first
  // frames, not on the first press, when a pipeline not ready yet left the tool undrawn.)
  const root = new THREE.Group(); root.name = `kit: ${look}`; props.add(root);
  const brass = KIT.brass(), steel = KIT.steel();
  // Dividers: two legs (brass rods tapering), two needles (steel cones), the hinge (a brass drum) and the handle.
  const leg = new THREE.CylinderGeometry(DIVIDERS.taper, 1, 1, 12, 1).translate(0, 0.5, 0), needle = new THREE.ConeGeometry(1, 1, 10).rotateX(Math.PI).translate(0, -0.5, 0);
  const legs = [new THREE.Mesh(leg, brass), new THREE.Mesh(leg, brass)], needles = [new THREE.Mesh(needle, steel), new THREE.Mesh(needle, steel)];
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.9, 24), brass), handle = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1, 16).translate(0, 0.5, 0), brass);
  // Band: two tacks (red plastic heads on steel pins) and the band's rods.
  const head = new THREE.SphereGeometry(1, 16, 12), pin = new THREE.CylinderGeometry(0.1, 0.05, 1, 6).translate(0, 0.5, 0);
  const rubber = KIT.rubber(), tackHead = KIT.keep(new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0.85, 0.08, 0.06), metalness: 0, roughness: 0.25, emissive: new THREE.Color(0.2, 0.01, 0.01) }));
  const tacks = [0, 1].map(() => ({ head: new THREE.Mesh(head, tackHead), pin: new THREE.Mesh(pin, steel) }));
  const band = createRods(root, rubber, 600, 6);
  if (look === 'dividers') root.add(...legs, ...needles, hinge, handle);
  else for (const t of tacks) root.add(t.head, t.pin);
  for (const o of root.children) o.castShadow = true;
  KIT.neverCulled(root);
  const UP = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
  let lastLength = 0, twangAt = -1e9;
  /** `mesh` (its local y up its length) stood from rules' point `from` to `to`, `radius` m wide. */
  const standFromTo = (mesh: THREE.Object3D, from: P3, to: P3, radius: number) => {
    toThree(from, p); toThree(to, q); d.subVectors(q, p);
    const len = d.length();
    mesh.position.copy(p); mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(len)); mesh.scale.set(radius, len, radius);
  };
  return {
    draw(run: Run | null, mpp: number, now: number): void {
      root.position.y = run ? 0 : -20000;
      if (!run) return;
      const length = Math.hypot(run.b.x - run.a.x, run.b.y - run.a.y), ga = heightAt(run.a.x, run.a.y), gb = heightAt(run.b.x, run.b.y);
      if (look === 'dividers') {
        // The hinge over the run's middle, high enough to clear the ground between (each leg a straight line).
        const r = Math.max(DIVIDERS.legM, DIVIDERS.legPx * mpp), mid = { x: (run.a.x + run.b.x) / 2, y: (run.a.y + run.b.y) / 2 };
        let top = Math.max(ga, gb) + Math.max(DIVIDERS.leastM, length * DIVIDERS.rise);
        for (let k = 1; k < 16; k++) { const t = k / 16, x = run.a.x + (run.b.x - run.a.x) * t, y = run.a.y + (run.b.y - run.a.y) * t, along = t < 0.5 ? t * 2 : (1 - t) * 2, end = t < 0.5 ? ga : gb; top = Math.max(top, end + (heightAt(x, y) + r * 2 - end) / Math.max(along, 0.05)); }
        const h = { ...mid, z: top };
        for (const [k, end] of [{ ...run.a, z: ga }, { ...run.b, z: gb }].entries()) {
          // (The needle's tip in the ground at the end, the leg from the needle's foot to the hinge.)
          const tipLen = Math.hypot(length / 2, top - end.z) * DIVIDERS.needle, ux = (h.x - end.x), uy = (h.y - end.y), uz = (h.z - end.z), ul = Math.hypot(ux, uy, uz);
          const foot = { x: end.x + (ux / ul) * tipLen, y: end.y + (uy / ul) * tipLen, z: end.z - r * 0.3 + (uz / ul) * tipLen };
          standFromTo(legs[k]!, foot, h, r);
          standFromTo(needles[k]!, foot, { x: end.x, y: end.y, z: end.z - r * 0.3 }, r * DIVIDERS.taper * 0.9);
          // (The needle's cone stands down its length: its scale's y is its length.)
          needles[k]!.position.copy(toThree(foot, p)); needles[k]!.quaternion.setFromUnitVectors(UP, d.set(foot.x - end.x, foot.z - end.z + r * 0.3, -(foot.y - end.y)).normalize()); needles[k]!.scale.set(r * 0.42, tipLen, r * 0.42);
        }
        // (The hinge's drum across the plane of the legs, the handle up from it.)
        hinge.position.copy(toThree(h, p)); hinge.quaternion.setFromUnitVectors(UP, d.set(-(run.b.y - run.a.y), 0, -(run.b.x - run.a.x)).normalize()); hinge.scale.setScalar(r * DIVIDERS.hinge);
        handle.position.copy(toThree({ ...h, z: h.z + r * DIVIDERS.hinge * 0.6 }, p)); handle.quaternion.identity(); handle.scale.set(r * 1.4, r * DIVIDERS.handle, r * 1.4);
        return;
      }
      // The band: a tack at each end, the band looped round their pins under the heads, taut, twanging as it is pulled.
      const hr = Math.max(BAND.headM, BAND.headPx * mpp), bw = Math.max(BAND.bandM, BAND.bandPx * mpp), rise = hr * BAND.rise;
      if (Math.abs(length - lastLength) > 1.5) twangAt = now;
      lastLength = length;
      for (const [k, end] of [{ ...run.a, z: ga }, { ...run.b, z: gb }].entries()) {
        tacks[k]!.pin.position.copy(toThree({ ...end, z: end.z - 0.5 }, p)); tacks[k]!.pin.scale.set(hr * 1.2, rise + 0.5, hr * 1.2);
        tacks[k]!.head.position.copy(toThree({ ...end, z: end.z + rise + hr * 0.8 }, p)); tacks[k]!.head.scale.set(hr, hr * 0.9, hr);
      }
      const ux = (run.b.x - run.a.x) / Math.max(length, 1e-3), uy = (run.b.y - run.a.y) / Math.max(length, 1e-3), nx = uy, ny = -ux, wrap = hr * 0.35, z = rise * 0.3;
      const ring = Math.max(0, 1 - (now - twangAt) / BAND.ringS), twang = ring * ring * BAND.twangM * Math.sin((now - twangAt) * 70);
      band.begin();
      for (const side of [1, -1]) {
        const a = { x: run.a.x + nx * wrap * side, y: run.a.y + ny * wrap * side, z: ga + z }, b = { x: run.b.x + nx * wrap * side, y: run.b.y + ny * wrap * side, z: gb + z };
        const pts = tautPoints(a, b, 10, bw * 1.3, heightAt);
        // (The twang: the strand thrown sideways in its middle, most at the middle.)
        const bent = pts.map(pt => { const t = Math.hypot(pt.x - a.x, pt.y - a.y) / Math.max(length, 1e-3), s = Math.sin(Math.PI * t) * twang * side; return { x: pt.x + nx * s, y: pt.y + ny * s, z: pt.z }; });
        for (let j = 1; j < bent.length; j++) band.rod(bent[j - 1]!, bent[j]!, bw);
      }
      // (Round each pin: a half loop behind it, away from the other tack.)
      for (const [end, gz, out] of [[run.a, ga, -1], [run.b, gb, 1]] as const) {
        let prev: P3 | null = null;
        for (let k = 0; k <= 8; k++) {
          const t = (k / 8) * Math.PI, c = Math.cos(t), s = Math.sin(t), pt = { x: end.x + nx * wrap * c + ux * wrap * s * out, y: end.y + ny * wrap * c + uy * wrap * s * out, z: gz + z };
          if (prev) band.rod(prev, pt, bw);
          prev = pt;
        }
      }
      band.end();
    },
    dispose(): void { props.remove(root); },
  };
}
