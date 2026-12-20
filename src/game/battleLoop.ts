/**
 * The battle's frame loop (a video game): each frame the rules stepped at the clock's fixed step in real time with pause
 * and speed (src/rules/clock.ts), the HUD's model made, the snapshot drawn by the view and heard by the audio, the marks
 * and the HUD brought up to date; the first frame drawn before the clock runs, held until the HUD has been painted once
 * (prepaint); and the battle's end, which stops it all.
 *
 * @module
 */
import { frameSteps, SPEEDS } from '../rules/clock';
import { isLost } from '../rules/refusal';
import { stepBattle } from '../rules/step';
import type { createAudio } from '../audio/audio';
import { startHudArrival } from '../ui/feedback';
import type { mountStatsOverlay } from '../ui/statsOverlay';
import type { BattleCtx } from './battleCtx';
import type { BattleMemos } from './battleMemos';
import type { marksDrawer } from './battleMarks';
import type { snapshotMaker } from './battleSnapshot';
import { hudModel, type HudModel } from './hudModel';
import type { Play } from './outerLoop';
import { pageFlags } from './pageFlags';
import type { ProfileDirector } from './profileDirector';
import type { BattleRun } from './stage';
import type { StrikeHook } from './strikeHookTypes';
import { fadeIntro } from '../ui/intro/introScreen';

/** The longest the game waits for the HUD's first paint before its first battle step, ms (prepaint). */
const PREPAINT_MS = 3000;
/** The frames painted after it before the first step (two left a raster of about 100 ms in the first frames). */
const PREPAINT_FRAMES = 6;

/** What the loop runs with: the mission's watch over the battle (its outcome and stars), the orders (whether a call is
 * being drawn), the memos, the camera's key pan, the stats overlay, the snapshot maker, the marks, the HUD, the page's
 * sound, the dive's landing, the test hook (removed at the end), the radio's calls heard after the rules' steps (null
 * without a mission), the profiling scene's stand-in player (src/game/profileDirector.ts; null in every other
 * battle), and the page's own clean-up at the end. */
interface LoopParts {
  ending: ReturnType<NonNullable<Play['watch']>> | undefined;
  orders: { isDrawing(): boolean };
  memos: BattleMemos;
  keyPan(dt: number): void;
  stats: ReturnType<typeof mountStatsOverlay>;
  snapshotOf: ReturnType<typeof snapshotMaker>;
  drawMarks: ReturnType<typeof marksDrawer>;
  hud: { update(hud: HudModel): void };
  audio: ReturnType<typeof createAudio>;
  landed: Promise<void>;
  hook: StrikeHook;
  radio: (() => void) | null;
  director: ProfileDirector | null;
  teardown(): void;
}

/** Starts the frame loop of the battle `ctx` with `parts`: the battle's run, which `end()`s it. */
export function startLoop(ctx: BattleCtx, parts: LoopParts): BattleRun {
  const { battle, table, view, clock, camera, ui } = ctx, { ending, orders, memos, stats, snapshotOf, drawMarks, audio, landed, hook, director } = parts;
  /** The last frame's time, ms. */
  let last = performance.now();
  /** Whether the mission has ended (its outcome reached: the clock held, the result screen up). */
  let isEnded = false;
  /** The frame asked for, whether the battle has ended (its frames and its prepaint then do nothing), and what settles
   * `begun`. */
  let frameId = 0, isOver = false, onBegun = () => {};
  /** The last picture the audio heard: heard once more with nothing in it as the battle ends, so its engines stop. */
  let heard: Parameters<typeof audio.hear>[0] | null = null;
  const begun = new Promise<void>(r => { onBegun = r; });
  /** The first frame: the scene drawn at the battle's start, its clock not run until the HUD has been painted once
   * (prepaint). */
  let isFirst = true;
  /** The checks' fast clock (?testSpeed=N): fast play runs at N instead of the player's ×4, so a check's battles left
   * to be lost end sooner. Never on the watch nor the keys: the clock's speed stays ×4, only its frames are stretched. */
  const testFast = pageFlags().testSpeed;
  const frame = (now: number) => {
    if (isOver) return;
    // (The stats overlay round the whole frame: the rules' steps, the picture, the HUD.)
    stats.begin();
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    // The battle stops where it is lost: the position fallen, the clock held.
    if (isLost(battle)) clock.isPaused = true;
    const n = isFirst ? 0 : frameSteps(clock, testFast && clock.speed === SPEEDS[1] ? (dt * testFast) / SPEEDS[1] : dt);
    for (let k = 0; k < n; k++) {
      // (The profiling scene's calls, due by the game's time: made before the step, as a player's are.)
      director?.order(battle, table);
      stepBattle(battle, table);
      // A mission ends on its outcome: the clock held, the result screen up.
      if (ending?.afterStep(table)) { clock.isPaused = true; isEnded = true; break; }
    }
    parts.keyPan(dt);
    // (The profiling scene's camera, on its fixed path by the game's time: the same places every run.)
    director?.aim(camera, battle.time);
    const hud = hudModel(battle, table, { picked: ui.picked, isDrawing: orders.isDrawing() || ui.stagedLoss !== null, forecastLoss: ui.stagedLoss ?? memos.forecast.value?.loss ?? null, isEnded }, clock);
    // The mission's stars, live from its tally (src/game/starView.ts).
    hud.stars = ending?.stars() ?? [];
    const snapshot = snapshotOf(hud), positions = snapshot.positions;
    view.draw(snapshot);
    // The marks in the world begun again: the overlay's builders below add theirs, the view's next draw sends them.
    view.marks?.begin();
    // The audio hears what the picture is handed (src/audio/audio.ts): it decides nothing.
    if (n > 0) parts.radio?.();
    audio.hear(snapshot);
    heard = snapshot;
    // The marks: the economy's, the positions', the calls' and the threat's (src/game/battleMarks.ts).
    drawMarks(hud, positions);
    memos.keepTrails();
    // The HUD's frame: the cards, the shelf, the stopwatch, the pause panel, the motions.
    parts.hud.update(hud);
    ui.frames++;
    // (The battle's first frame drawn again, its clock held, until the picture has drawn one whole (View.isWhole: none of
    // its draws passed over while its pipeline is made, the ground left as haze for seconds on a cold try-out link).)
    if (isFirst && view.isWhole && !view.isWhole()) { stats.end(); frameId = requestAnimationFrame(frame); return; }
    if (isFirst) {
      // The battle's first step only once the HUD is painted: its first raster held the first frames of play by about
      // 300 ms (the look's file, 2026-11-26), now spent before the clock runs, the view's frame timing started after it.
      isFirst = false;
      onBegun();
      // (The intro's held title on a battle's page faded off its first frame: src/ui/intro/introScreen.ts.)
      fadeIntro();
      void prepaint().then(() => {
        if (isOver) return;
        view.restartTiming?.(); last = performance.now(); frameId = requestAnimationFrame(frame);
        // The HUD painted once: it arrives once the dive has landed.
        void landed.then(() => { if (!isOver) startHudArrival(); });
      });
      stats.end();
      return;
    }
    const counts = view.graphics?.frameStats();
    if (counts) stats.sample(counts);
    stats.end();
    frameId = requestAnimationFrame(frame);
  };
  // (The view's timing and its quality choice started afresh before the first frame: on the one-page game's "again" the
  // view last drew the battle before, behind its result, and the first frame read as some 4 s long stepped the rung
  // down; the next rung's shaders, never warmed, stepped it down again, to rung 4, the first "again" taking 30 s.)
  view.restartTiming?.();
  frameId = requestAnimationFrame(frame);
  return {
    begun,
    camera: () => ({ ...camera, at: { ...camera.at } }),
    end() {
      if (!isOver) {
        isOver = true;
        cancelAnimationFrame(frameId);
        parts.teardown();
        if (heard) audio.hear(Object.fromEntries(Object.entries(heard).map(([k, v]) => [k, Array.isArray(v) ? [] : v])) as typeof heard);
        if (window.__strike === hook) delete window.__strike;
      }
      return { camera: { ...camera, at: { ...camera.at } } };
    },
  };
}

/** The HUD painted once (the first-frame freeze, 2026-11-26: the browser's first raster of the HUD's page cost about
 * 300 ms on the GPU's own thread, holding the picture): the intro gone (faded off the first frame,
 * src/ui/intro/introScreen.ts, and what it covers is not painted), every picture of the HUD decoded (the cards' portraits,
 * the tray's, the plates), its faces loaded, then PREPAINT_FRAMES frames painted. At most PREPAINT_MS in all. */
async function prepaint(): Promise<void> {
  const until = performance.now() + PREPAINT_MS, nextFrame = () => new Promise(r => requestAnimationFrame(r));
  while (document.getElementById('splash') && performance.now() < until) await nextFrame();
  await Promise.race([
    Promise.all([...document.querySelectorAll('img')].map(i => i.decode().catch(() => undefined))).then(() => document.fonts.ready),
    new Promise(r => setTimeout(r, Math.max(0, until - performance.now()))),
  ]);
  for (let k = 0; k < PREPAINT_FRAMES; k++) await nextFrame();
}
