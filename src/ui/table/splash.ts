/**
 * The loading splash (a video game's first screen; the owner's pick of 2026-12-09, fez B): the studio's logo, FEZ
 * GAMES with its fez, cast by the room's lamp as a shadow on the bare table (titleShadow.ts), a still frame while the
 * game warms up behind it, then handed on to the chooser.
 *
 * - **The image:** the page paints a picture of that frame from its very first paint (look/game.html, `#loading`, baked
 *   by tools/bakeSplash.mjs), as the canvas may stall for seconds while the game warms up.
 * - **The live table** starts in the same state (`SPLASH_STATE`): the camera at `splashShot`, the dossiers off the
 *   table, the logo in the lamp's light, the title behind the light. Its first frame matches the picture, so once the
 *   game is ready (src/game/startup.ts) the picture fades over it unseen (`SPLASH.fadeS`).
 * - **The hand-off** (`handOffAt`): the logo fades, the camera eases to the chooser's view, the dossiers slide in from
 *   the sides, and the title's arrival starts once the camera is there.
 *
 * `?splash=off` (the checks' and the shot tools' choice, as `?titleFocus=off`): the chooser at once, no splash.
 * `?splash=hold`: held in the splash state (tools/bakeSplash.mjs).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { isStarting, whenGameReady } from '../../game/startup';
import type { Room } from './room';
import { chooserShot, ease, type Shot } from './tableShots';

/** The splash: the camera's look at the logo's middle (m, the table's frame), its pitch (deg, steeper than the
 * chooser's 60, so the dossiers' row is below the frame) and distance (m); the picture's aspect (it covers the window);
 * how long the picture takes to fade over the live frame, the hand-off's camera move, and the least time the logo is
 * shown from the page's start (a fast start still lets it be read), s. */
export const SPLASH = { look: [0, 0.9, -0.575] as const, pitchDeg: 75, distM: 2.2, aspect: 16 / 9, fadeS: 0.6, moveS: 1.6, leastS: 1.5 } as const;

/** The hand-off's beats, shares of the camera's move: the logo fading out (from, to), the dossiers sliding in (from,
 * to). The title's arrival starts at the move's end. */
const HANDOFF = { logo: [0, 0.35], slide: [0.25, 0.85] } as const;

/** The splash's camera for a window of aspect `aspect` (width over height), its field `fov` (deg, the chooser's): over
 * the logo at SPLASH's pitch and distance. A window wider than the picture shows the picture's middle band (it covers
 * the window), so the camera's field narrows to that band: its first frame matches the picture. */
export function splashShot(aspect: number, fov: number): Shot {
  const [x, y, z] = SPLASH.look, el = THREE.MathUtils.degToRad(SPLASH.pitchDeg);
  const look = new THREE.Vector3(x, y, z), pos = new THREE.Vector3(x, y + SPLASH.distM * Math.sin(el), z + SPLASH.distM * Math.cos(el));
  const half = THREE.MathUtils.degToRad(fov / 2), wide = aspect > SPLASH.aspect;
  return { pos, look, fov: wide ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) * (SPLASH.aspect / aspect))) : fov };
}

/** The splash's own state on the table: the logo's strength (0 to 1), how far the dossiers are slid off (0 on their
 * places, 1 off the table), and whether the title is held behind the light. */
export interface SplashState { logo: number; slide: number; holdsTitle: boolean }

/** The splash's state as it starts: the logo shown, the dossiers off the table, the title behind the light. */
export const SPLASH_STATE: SplashState = { logo: 1, slide: 1, holdsTitle: true };

/** The state `u` of the way through the hand-off's camera move (0 to 1): the logo fading out, the dossiers sliding in,
 * eased; the title let go at the end. */
export function handOffAt(u: number): SplashState {
  const share = (from: number, to: number) => ease((u - from) / (to - from));
  return { logo: 1 - share(HANDOFF.logo[0], HANDOFF.logo[1]), slide: 1 - share(HANDOFF.slide[0], HANDOFF.slide[1]), holdsTitle: u < 1 };
}

/** What `query`'s `splash` asks: the splash shown and handed on (default), held (`hold`), or none (`off`). */
export function splashModeOf(query: URLSearchParams): 'on' | 'hold' | 'off' {
  const v = query.get('splash');
  return v === 'off' ? 'off' : v === 'hold' ? 'hold' : 'on';
}

/** Fades the splash picture `el` out over the live frame, then takes it away. */
function fadeOut(el: HTMLElement): Promise<void> {
  return new Promise(done => {
    el.style.transition = `opacity ${SPLASH.fadeS}s linear`;
    // (Next frame, so the transition starts from the picture shown.)
    requestAnimationFrame(() => { el.style.opacity = '0'; });
    setTimeout(() => { el.remove(); done(); }, SPLASH.fadeS * 1000 + 50);
  });
}

/** `n` of the page's frames gone by. */
const framesOn = (n: number) => new Promise<void>(done => { const step = (k: number) => (k <= 0 ? done() : requestAnimationFrame(() => step(k - 1))); step(n); });

/** What the splash moves on the table's screen: its room, its camera's rig and camera, and its state's trip (true
 * holds the dossiers' presses, as a trip does). */
interface SplashParts {
  st: { trip: boolean };
  room: Room;
  rig: { jumpTo(shot: Shot): void; moveTo(shot: Shot, seconds?: number, along?: (u: number) => void, then?: () => void): void };
  camera: THREE.PerspectiveCamera;
}

/** The splash on the page's first chooser, while the game starts up (`isStarting`): the table put in the splash state
 * under the page's picture (`#splash`), then, once the game is ready and the live frame drawn, the picture faded over
 * it and the hand-off played. False (and the picture taken away) when there is none: the page opened on a table
 * (`onChooser` false), `?splash=off`, or the game already started. */
export function startSplash(p: SplashParts, onChooser: boolean): boolean {
  const mode = splashModeOf(new URLSearchParams(location.search)), picture = document.getElementById('splash');
  if (!onChooser || mode === 'off' || !isStarting()) { picture?.remove(); return false; }
  const { st, room, rig, camera } = p, chooser = chooserShot(camera.aspect);
  room.splash(SPLASH_STATE);
  rig.jumpTo(splashShot(camera.aspect, chooser.fov));
  // (Held: the live splash alone, for the bake, tools/bakeSplash.mjs.)
  if (mode === 'hold') { picture?.remove(); return true; }
  st.trip = true;
  const least = new Promise<void>(done => { setTimeout(done, Math.max(0, SPLASH.leastS * 1000 - performance.now())); });
  void Promise.all([whenGameReady(), least]).then(() => framesOn(2)).then(() => (picture ? fadeOut(picture) : undefined)).then(() => {
    rig.moveTo(chooserShot(camera.aspect), SPLASH.moveS, u => room.splash(handOffAt(u)), () => { room.splash(null); st.trip = false; });
  });
  return true;
}
