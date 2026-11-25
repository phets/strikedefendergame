/**
 * The page: the area loaded, the picture made (src/render/view.ts), the clock run in real time with pause (P) and
 * speed ([ and ]), the camera moved by the player. The rules step at the clock's fixed step; the picture draws each
 * frame from a snapshot.
 *
 * @module
 */
import { frameSteps, newClock, nextSpeed } from './rules/clock';
import { loadArea } from './game/loadArea';
import { createView, type CameraState } from './render/view';
import { listenCamera } from './ui/camera';

/** The area played (docs/STRIKE-GAME-PLAN.md: 1985, Point Alpha). */
const AREA = 'pointalpha-1985';

/** What the smoke check reads of the game (window.__strike). */
declare global { interface Window { __strike?: { time: () => number; isPaused: () => boolean; backend: () => string; frames: () => number } } }

/** Minutes and seconds. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

async function start(): Promise<void> {
  const area = await loadArea(AREA);
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const view = await createView(area, canvas);
  const camera: CameraState = { at: { x: 0, y: 0 }, az: Math.PI / 2, el: 0.75, dist: 9000 };
  const input = listenCamera(canvas, camera);
  const clock = newClock();
  const hud = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'hud' }));
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyP') clock.isPaused = !clock.isPaused;
    if (e.code === 'BracketRight') clock.speed = nextSpeed(clock.speed, 1);
    if (e.code === 'BracketLeft') clock.speed = nextSpeed(clock.speed, -1);
  });
  window.addEventListener('resize', () => view.resize(innerWidth, innerHeight));

  let last = performance.now(), frames = 0;
  window.__strike = { time: () => clock.time, isPaused: () => clock.isPaused, backend: () => view.backend, frames: () => frames };
  const frame = (now: number) => {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    frameSteps(clock, dt);
    input.keyPan(dt);
    hud.textContent = `${mmss(clock.time)}${clock.isPaused ? ' · PAUSED' : ''} · ×${clock.speed}   (P pause · [ ] speed · wheel zoom · right-drag turn · WASD pan)`;
    view.draw({ clock: { time: clock.time, speed: clock.speed, isPaused: clock.isPaused }, camera });
    frames++;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch(e => { document.body.textContent = `The game could not start: ${String(e)}`; console.error(e); });
