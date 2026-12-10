/**
 * The table kit's 3D pieces for one battle (the mock-ups of src/ui/kit/kitLook.ts, in the strike video game): the
 * front's strings and pins or the projector's dust, the call's dividers or rubber band, the post's pennant, made for
 * the look the page asks for and drawn each frame from what the marks draw (battleMarks.ts). Nothing when the page
 * asks for none.
 *
 * @module
 */
import type * as THREE from 'three/webgpu';
import { offset, type Laid } from '../../rules/pattern';
import { ZONES } from '../../render/marks/frontZones';
import { callLook, flagLook, frontLook, markLook } from './kitLook';
import { setProjector } from '../../render/marks/projector';
import { createFrontString } from './frontString';
import { createProjectorDust } from './projectorDust';
import { createCallTool } from './callTools';
import { createPennant, footOf } from './pennant';
import { UNDRAIN } from './kitParts';

/** What the kit needs of the view: its props group, the metres a px at a point. */
interface KitView { props?: THREE.Group; metresPerPx(p: { x: number; y: number; z: number }): number; undrain?: { sat: { value: number }; gain: { value: number } } }

/** The kit for a battle on `view` over the ground `heightAt`; null when no look asks for a piece. */
export function createKit(view: KitView, heightAt: (x: number, y: number) => number, camera: { at: { x: number; y: number }; dist: number }, roads: readonly { pts: readonly (readonly [number, number])[] }[]) {
  setProjector(markLook() === 'projector');
  const props = view.props;
  if (!props) return null;
  const front = frontLook(), call = callLook(), flag = flagLook();
  const string = front === 'string' ? createFrontString(props, heightAt) : null, dust = front === 'projector' ? createProjectorDust(props) : null;
  const tool = call === 'dividers' || call === 'band' ? createCallTool(call, props, heightAt) : null, pennant = flag === 'pennant' ? createPennant(props, heightAt) : null;
  if (!string && !dust && !tool && !pennant) return null;
  const mppAt = (x: number, y: number) => view.metresPerPx({ x, y, z: heightAt(x, y) });
  /** The post the pennant was placed for, and its wire's foot. */
  let post: { x: number; y: number } | null = null, foot: { x: number; y: number } | null = null;
  return {
    pennant,
    /** The pause's drain pushed back this frame (View.undrain). */
    undrain(): void { UNDRAIN.sat.value = view.undrain?.sat.value ?? 1; UNDRAIN.gain.value = view.undrain?.gain.value ?? 1; },
    /** The front's pieces this frame (`time` the battle's, s). */
    front(time: number): void {
      if (!string) return;
      const b = ZONES.u.box.value as THREE.Vector4, x = (b.x + b.z) / 2, y = (b.y + b.w) / 2;
      string.draw(time, performance.now() / 1000, mppAt(x, y));
    },
    /** The projector's dust this frame, round the camera's target (every battle). */
    beam(): void {
      // (The metres a px over the distance, the same everywhere: the camera's target's.)
      dust?.draw(mppAt(camera.at.x, camera.at.y) / Math.max(1, camera.dist), heightAt(camera.at.x, camera.at.y), camera.at, camera.dist);
    },
    /** The call being drawn (`laid` null: none). */
    call(laid: Laid | null): void {
      if (!tool) return;
      const run = laid && laid.length > 1 ? { a: laid.start, b: offset(laid.start, laid.heading, laid.length, 0) } : null;
      tool.draw(run, run ? mppAt((run.a.x + run.b.x) / 2, (run.a.y + run.b.y) / 2) : 1, performance.now() / 1000);
    },
    /** The post's pennant (`at` null: none). */
    flag(at: { x: number; y: number } | null, rgb: string, hold: number): void {
      if (!pennant) return;
      if (at && (!post || post.x !== at.x || post.y !== at.y)) { post = { ...at }; foot = footOf(at, roads); }
      pennant.draw(at ? foot : null, rgb, hold, foot ? mppAt(foot.x, foot.y) : 1);
    },
  };
}
