/**
 * @module
 * The GPU's time per render pass (a video game's frame profiler, for the stats and the measures): three's timestamp
 * queries already time every render call; this names each call as it begins (an inspector) and sums the last resolved
 * frame's times by name. Only while the renderer tracks timestamps (the stats overlay, `?gputime`).
 */
import * as THREE from 'three/webgpu';

/** The passes a frame's time is split into, ms. */
export type PassTimes = Record<string, number>;

/** The name of a render call: the shadow maps (the world drawn from a light's orthographic camera), the world (from
 * the player's camera), or a post pass named by the picture it draws into (three's nodes name their targets:
 * 'GTAONode.AO', 'TRAANode.resolve', 'SSRNode.SSR'; the canvas is 'screen'). */
function passOf(scene: THREE.Object3D, camera: THREE.Camera, target: THREE.RenderTarget | null): string {
  if ((scene as THREE.Scene).isScene) return (camera as THREE.OrthographicCamera).isOrthographicCamera ? 'shadows' : 'world';
  const name = target?.texture?.name ?? '';
  if (!target) return 'screen';
  if (name.startsWith('GTAO')) return 'ao';
  if (name.startsWith('TRAA')) return 'traa';
  if (name.startsWith('SSR')) return 'reflections';
  return 'post';
}

/** The frame a timestamp id belongs to (three's ids end ':f<frame>'). */
const frameOf = (uid: string) => Number(uid.slice(uid.lastIndexOf(':f') + 2));

/** Times per pass for `renderer`: install() once; times() the newest frame resolved (after resolveTimestampsAsync), or
 * null when the read-back held nothing new. */
export function createPassTimer(renderer: THREE.WebGPURenderer): { install(): void; times(): PassTimes | null } {
  /** Each render call's name by its timestamp id, until read. */
  const named = new Map<string, string>();
  class Namer extends THREE.InspectorBase {
    override beginRender(uid: string, scene: THREE.Object3D, camera: THREE.Camera, target: THREE.RenderTarget | null): void {
      if (named.size < 4096) named.set(uid, passOf(scene, camera, target));
    }
  }
  return {
    install() { renderer.inspector = new Namer(); },
    times() {
      const pool = (renderer.backend as unknown as { timestampQueryPool?: Record<string, { timestamps?: Map<string, number> } | undefined> }).timestampQueryPool?.render;
      // (Only the newest frame of the read-back, the one its total is: a read-back holds every frame drawn since the last.
      // A read-back with nothing new keeps the last one's times, its calls named already: then nothing new is returned.)
      let newest = -1;
      for (const uid of pool?.timestamps?.keys() ?? []) if (named.has(uid)) newest = Math.max(newest, frameOf(uid));
      if (newest < 0) return null;
      const out: PassTimes = {};
      for (const [uid, ms] of pool?.timestamps ?? []) {
        const name = named.get(uid);
        named.delete(uid);
        if (name === undefined || frameOf(uid) !== newest) continue;
        out[name] = (out[name] ?? 0) + ms;
      }
      // (Names of frames never resolved: dropped once they pile up.)
      if (named.size >= 4096) named.clear();
      return out;
    },
  };
}
