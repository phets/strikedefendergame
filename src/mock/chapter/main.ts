/**
 * The chapter screen's 3D mock-ups' page (look/chapter-mock.html?c=a|b|c|d; a video game): one concept drawn by the
 * game's own renderer (three's WebGPU), looping. `?hold=1` stops the loop for the pictures' tool
 * (tools/chapterMockShots.mjs), which asks for a frame at a time: `window.__mock.frame(t)`.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { ktx2Loader } from '../../render/look/ktx2';
import { loadKit, type Concept } from './shared';

const query = new URLSearchParams(location.search), which = query.get('c') ?? 'a';
const api: { ready: boolean; error?: string; loop: number; stills: Record<string, number>; frame(t: number): Promise<void>; ms?: number } = { ready: false, loop: 0, stills: {}, frame: async () => {} };
(window as unknown as { __mock: typeof api }).__mock = api;

async function start(): Promise<void> {
  // (No MSAA for the live battlefield: the look's post chain reads the depth buffer.)
  const renderer = new THREE.WebGPURenderer({ antialias: which !== 'b' });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.AgXToneMapping;
  await renderer.init();
  renderer.shadowMap.enabled = true;
  document.body.appendChild(renderer.domElement);
  ktx2Loader(renderer);
  await loadKit();
  const FILES = import.meta.glob<Record<string, (r: THREE.WebGPURenderer) => Promise<Concept>>>('./concept*.ts');
  const mod = await FILES[`./concept${which.toUpperCase()}.ts`]!();
  const make = Object.values(mod)[0]!;
  const c: Concept = await make(renderer);
  const draw = async (t: number) => {
    c.camera.aspect = innerWidth / innerHeight;
    c.update(t);
    if (c.render) await c.render(); else await renderer.renderAsync(c.scene, c.camera);
  };
  addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight));
  Object.assign(api, { loop: c.loop, stills: c.stills, frame: draw });
  await draw(0);
  api.ready = true;
  if (query.get('hold')) return;
  const t0 = performance.now(), label = document.body.appendChild(document.createElement('div'));
  label.style.cssText = 'position:fixed;right:8px;bottom:6px;font:11px monospace;color:#fff;opacity:.6';
  let mean = 16, last = t0;
  const tick = async () => {
    const now = performance.now();
    mean = mean * 0.95 + (now - last) * 0.05; last = now;
    await draw(((now - t0) / 1000) % c.loop);
    api.ms = mean;
    label.textContent = `${mean.toFixed(1)} ms`;
    requestAnimationFrame(() => void tick());
  };
  void tick();
}

start().catch(e => { api.error = String((e as Error)?.stack ?? e); api.ready = true; console.error(e); });
