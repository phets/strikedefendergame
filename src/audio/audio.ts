/**
 * The game's audio (a video game): one Web Audio context, started on the player's first press or key (browsers allow
 * sound only then), with its buses: the world's effects, the music and the panels' sounds, mixed into
 * the master and through a limiter. Each frame it is handed the snapshot the picture draws (src/render/view.ts) and
 * hears it from the camera (src/audio/hearing.ts): the aircraft's engines, the columns, the guns, the one-shots of
 * what began this frame (src/audio/cues.ts). A pause ducks and dulls everything but the panels' own sounds; the game's
 * speed never pitches a voice. M mutes; - and = set the volume; both are kept in this browser. It decides nothing.
 *
 * @module
 */
import type { Snapshot } from '../render/view';
import { Cues, type Cue } from './cues';
import { EngineVoice, ENGINE_SOUNDS } from './engines';
import { dopplerOf, earOf, heardAt, type Ear } from './hearing';
import * as sfx from './sfx';
import { blast, cookOff, sizeOf } from './blast';
import { gunStartOf, latencyOf, loadClips, playClip, preloadClips, takesOf } from './clips';
import { clickOf, latch } from './clicks';
import { beatOf, unlockSound } from './unlock';
import { dangerOf, Music } from './music';
import { onNearMiss } from '../render/nearMiss';
import { RadioQueue } from './radioQueue';
import { clipsFor, pickOf, RadioSet, VOICE_URLS, type RadioEventLike } from './radioVoice';
import { WatchSound } from './watch';
import { canopyAt, canopySnap, flagUp, touchdown } from './para';

/** What the audio has played, by name, the newest last (the last 200): read by the headless checks as
 * `window.__audio.heard`, never by the game. */
export const HEARD: string[] = [];

/** Notes that sound `name` was played. */
const note = (name: string) => { HEARD.push(name); if (HEARD.length > 200) HEARD.shift(); };

/** Where the player's volume and mute are kept. */
const KEPT = 'strike.audio';

/** The buses a sound plays into. */
export interface Buses { world: GainNode; music: GainNode; panel: GainNode; radio: GainNode }

/** The audio, once made: hear each frame, and set the volume. */
export interface GameAudio {
  /** Hears frame `s` (nothing before the first press). */
  hear(s: Snapshot): void;
  /** The context and buses once started, else null (for the music and the voices). */
  readonly started: { ctx: AudioContext; buses: Buses } | null;
  /** The score, once started (the menu's theme and the stingers: src/audio/music.ts). */
  readonly music: Music | null;
  /** The ground's height (to place the camera's eye), once the area is loaded. */
  setGround(heightAt: (x: number, y: number) => number): void;
  /** The screen shown (the outer loop's, src/game/outerModel.ts onScreen): the chapter's theme, the battle's score, a
   * result's stinger. */
  screen(s: { is: 'chapter' | 'mission' } | { is: 'result'; won: boolean; stars: number }): void;
  /** The volume, 0 to 1 (the pause panel's lever: eleven steps are 0, 0.1 ... 1); kept in this browser. */
  readonly volume: number;
  /** Sets the volume, 0 to 1 (clamped), kept in this browser. */
  setVolume(v: number): void;
  /** Whether the sound is muted (the pause panel's mute cap, or M); kept in this browser. */
  readonly isMuted: boolean;
  /** Mutes or unmutes, kept in this browser. */
  setMuted(isMuted: boolean): void;
  /** Plays the cannot-afford buzz (the panels call it). */
  denied(): void;
  /** Queues the radio's events of mission `missionId` (src/game/radioEvents.ts), said one at a time as frames pass. */
  radio(events: readonly RadioEventLike[], missionId: string): void;
}

/** The volume and mute kept in this browser. */
function loadKept(): { volume: number; isMuted: boolean } {
  try { const k = JSON.parse(localStorage.getItem(KEPT) ?? '{}'); return { volume: typeof k.volume === 'number' ? k.volume : 0.8, isMuted: !!k.isMuted }; } catch { return { volume: 0.8, isMuted: false }; }
}

/** The mixing desk: the buses into the master, the master through the pause's dulling and a limiter. */
function desk(ctx: AudioContext): { buses: Buses; master: GainNode; duck: GainNode; dull: BiquadFilterNode } {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6; limiter.knee.value = 3; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.2;
  const master = ctx.createGain(), duck = ctx.createGain(), dull = sfx.filter(ctx, 'lowpass', 20000);
  master.connect(limiter).connect(ctx.destination);
  duck.connect(dull).connect(master);
  const bus = (to: AudioNode, level: number) => { const g = ctx.createGain(); g.gain.value = level; g.connect(to); return g; };
  return { buses: { world: bus(duck, 0.9), music: bus(duck, 0.8), panel: bus(master, 1), radio: bus(master, 1) }, master, duck, dull };
}

/** The game's audio. */
export function createAudio(): GameAudio {
  let heightAt: (x: number, y: number) => number = () => 0;
  /** The screen last shown, applied to the music once it has started. */
  let shown: Parameters<GameAudio['screen']>[0] = { is: 'mission' };
  const kept = loadKept();
  let music: Music | null = null;
  const applyScreen = () => { if (!music || !started) return; if (shown.is === 'result') resultMoment(started.ctx, started.buses.panel, music, shown.won, shown.stars); else music.menu(shown.is === 'chapter'); };
  let started: { ctx: AudioContext; buses: Buses; master: GainNode; duck: GainNode; dull: BiquadFilterNode } | null = null;
  const setMaster = () => { if (started) started.master.gain.setTargetAtTime(kept.isMuted ? 0 : kept.volume, started.ctx.currentTime, 0.05); };
  const keep = () => { try { localStorage.setItem(KEPT, JSON.stringify(kept)); } catch { /* not kept in this browser */ } };
  const start = () => {
    if (!started) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      started = { ctx, ...desk(ctx) }; setMaster();
      void loadClips(ctx, CLIPS);
      void loadClips(ctx, VOICE_URLS);
      radioSet = new RadioSet(ctx, started.buses.radio);
      // The music keeps time on its own clock, also on screens with no frames (the chapter's).
      music = new Music(ctx, started.buses.music); applyScreen();
      setInterval(() => { if (ctx.state === 'running') music?.tick(); }, 100);
    }
    if (started.ctx.state === 'suspended') void started.ctx.resume();
  };
  // A press starts the audio, and the panels' presses click (src/audio/clicks.ts).
  // For the headless checks only: what was played, and the context and buses once started (the mix recordings).
  (window as { __audio?: unknown }).__audio = { heard: HEARD, get started() { return started; } };
  window.addEventListener('pointerdown', e => {
    start();
    const c = clickOf(e.target as Element | null), d = started;
    if (!c || !d) return;
    note(`click:${c}`);
    if (c === 'refused') sfx.denied(d.ctx, d.buses.panel);
    else latch(d.ctx, d.buses.panel, c === 'tile');
  }, { capture: true });
  // A chapter's seat opening in the map room (src/ui/table/tableScreen.ts): its beat's sounds (src/audio/unlock.ts).
  // A store or round seated on the unit shelf as its unit reloads (src/ui/shelf/shelf.ts): the rack's click (Sound's
  // recorded take, quiet; a latch's tick until it is in).
  window.addEventListener('strike:seat', () => { if (!started) return; note('seat'); if (!playClip(started.ctx, started.buses.panel, 'shelf-seat', { gain: 0.2 })) latch(started.ctx, started.buses.panel, true); });
  // A call refused over a vehicle under forest (src/game/app.ts): the panels' refusal, at the press.
  window.addEventListener('strike:refused', () => { if (started) { note('click:refused'); sfx.denied(started.ctx, started.buses.panel); } });
  window.addEventListener('strike:unlock', e => { if (started) { note('unlock'); unlockSound(started.ctx, started.buses.panel, beatOf((e as CustomEvent).detail)); } });
  window.addEventListener('keydown', e => {
    start();
    // A card's number key latches it as its press would.
    if (/^Digit[1-9]$/.test(e.code) && started) { note('click:card'); latch(started.ctx, started.buses.panel, false); }
    // R opens and closes the request tray, as its cap does.
    if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && started) { note('click:tile'); latch(started.ctx, started.buses.panel, true); }
    if (e.code === 'KeyM') kept.isMuted = !kept.isMuted;
    else if (e.code === 'Minus') kept.volume = Math.max(0, Math.round((kept.volume - 0.1) * 10) / 10);
    else if (e.code === 'Equal') kept.volume = Math.min(1, Math.round((kept.volume + 0.1) * 10) / 10);
    else return;
    setMaster(); keep();
  }, { capture: true });

  // The radio: its queue (told battle time and speed, it waits in real time), the set it plays through, the clip said last by each speaker.
  const radioQ = new RadioQueue<{ e: RadioEventLike; missionId: string }>(), lastClip = new Map<string, string>();
  let radioSet: RadioSet | null = null;
  // The stopwatch: its presses heard as the page's strike:watch events, its escapement ticked each frame (src/audio/watch.ts).
  const watch = new WatchSound(() => started && { ctx: started.ctx, bus: started.buses.panel }, window, note);
  const cues = new Cues(), planes = new Map<string, { voice: EngineVoice; dist: number }>();
  let column: EngineVoice | null = null, guns: EngineVoice | null = null, canopy: EngineVoice | null = null, lastT = 0, wasPaused = false, lastSpeed = 1;
  // A chunk of debris thrown at the camera (the picture's, src/render/nearMiss.ts): its whoosh, loudest as it passes
  // (its game time on the sound's clock, early by the device's latency), panned to its side; none while paused.
  onNearMiss(e => {
    if (!started || started.ctx.state !== 'running' || wasPaused) return;
    const ctx = started.ctx, latencyS = Math.min(0.5, (ctx.baseLatency ?? 0) + (ctx.outputLatency ?? 0));
    sfx.whoosh(ctx, started.buses.world, e.side, sfx.soundTimeOf(ctx.currentTime, e.passAt, lastT, lastSpeed, latencyS));
  });
  /** Starts the radio's next line at battle time `t`, if one is due: a clip of it (never the one its speaker said
   * last), the world ducked 4 dB under it; a line with no clip is passed over. */
  const speak = (ctx: AudioContext, buses: Buses, t: number) => {
    const set = radioSet;
    if (!set) return;
    for (let tries = 0; tries < 8; tries++) {
      const n = radioQ.next(t, set.isSpeaking, lastSpeed);
      if (!n) return;
      const { e, missionId } = n.line.event, clip = pickOf(clipsFor(e, missionId, f => takesOf(ctx, f).length > 0), lastClip.get(n.line.speaker) ?? null);
      const buf = clip ? takesOf(ctx, clip.file)[0] : undefined;
      if (!clip || !buf) { radioQ.ended(-Infinity); continue; }
      lastClip.set(n.line.speaker, clip.file); note(`radio:${clip.id}`);
      set.say(buf, () => { radioQ.ended(lastT); buses.world.gain.setTargetAtTime(0.9, ctx.currentTime, 0.15); });
      buses.world.gain.setTargetAtTime(0.9 * 0.63, ctx.currentTime, 0.05);
      return;
    }
  };
  return {
    get started() { return started; },
    get music() { return music; },
    get volume() { return kept.volume; },
    setVolume(v) { kept.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : kept.volume)); setMaster(); keep(); },
    get isMuted() { return kept.isMuted; },
    setMuted(m) { kept.isMuted = m; setMaster(); keep(); },
    setGround(h) { heightAt = h; },
    screen(sc) { shown = sc; applyScreen(); },
    denied() { if (started) sfx.denied(started.ctx, started.buses.panel); },
    radio(events, missionId) {
      for (const e of events) {
        const speaker = e.by === 'control' ? 'control' : e.by.asset, key = e.is === 'starAtRisk' ? `${speaker}/star/${String(e.star)}` : undefined;
        radioQ.push({ is: e.is, speaker, priority: e.priority, t: e.t, event: { e, missionId } }, key);
      }
    },
    hear(s) {
      const found = cues.next(s);
      if (!started || started.ctx.state !== 'running') return;
      const { ctx, buses } = started, ear = earOf(s.camera, heightAt), dt = s.clock.time - lastT;
      watch.hear(lastT, s.clock.time, s.clock.isPaused);
      lastT = s.clock.time; lastSpeed = Math.max(0.1, s.clock.speed);
      if (s.clock.isPaused !== wasPaused) { wasPaused = s.clock.isPaused; pauseMix(started, wasPaused); }
      for (const c of found) play(ctx, buses, ear, c, music);
      if (!s.clock.isPaused) speak(ctx, buses, s.clock.time);
      music?.setMood({ danger: dangerIn(s) });
      hearPlanes(ctx, buses.world, ear, s, planes, dt);
      column ??= new EngineVoice(ctx, ENGINE_SOUNDS.column!, buses.world);
      guns ??= new EngineVoice(ctx, ENGINE_SOUNDS.aaGun!, buses.world);
      hearColumns(ear, s, column);
      hearGuns(ear, s, guns);
      canopy ??= new EngineVoice(ctx, ENGINE_SOUNDS.canopy!, buses.world);
      hearCanopies(ear, s, canopy);
    },
  };
}

/** The danger in frame `s` for the music (src/audio/music.ts dangerOf). */
function dangerIn(s: Snapshot): number {
  const p = s.positions?.[0];
  let running = 0, nearestM = Infinity;
  for (const u of s.units) {
    if (u.side === 'ours' || u.health <= 0) continue;
    running++;
    if (p) nearestM = Math.min(nearestM, Math.hypot(u.x - p.x, u.y - p.y));
  }
  return dangerOf({ running, nearestM, hold: p?.hold ?? 1 });
}

/** The money coming in within a 400 ms window, summed, and its tick's timer (the chits merge: pause-README 2.1). */
let earning: { sum: number; timer: ReturnType<typeof setTimeout> | null } = { sum: 0, timer: null };

/** Money in: its coin tick as the HUD's chit reaches the counter (520 ms), the chits of 400 ms one sum. */
function earn(ctx: AudioContext, out: AudioNode, amount: number): void {
  earning.sum += amount;
  if (earning.timer) return;
  earning.timer = setTimeout(() => { sfx.coin(ctx, out, earning.sum, ctx.currentTime + 0.12); earning = { sum: 0, timer: null }; }, 400);
}

/** A result's moment (pause-README 2.7 and 2.8): won, the sting, the WON stamp at 1350 ms and a ping for each star
 * every 350 ms after; lost, the falling sting and the LOST stamp at 1550 ms, no stars. */
function resultMoment(ctx: AudioContext, out: AudioNode, music: Music | null, won: boolean, stars: number): void {
  const t = ctx.currentTime;
  music?.sting(won, stars);
  sfx.stamp(ctx, out, t + (won ? 1.35 : 1.55));
  if (won) for (let k = 0; k < stars; k++) sfx.starPing(ctx, out, k, t + 1.35 + 0.35 * (k + 1));
}

/** A pause ducks and dulls the world, and the music (the panels' sounds stay clear). */
function pauseMix(d: { ctx: AudioContext; duck: GainNode; dull: BiquadFilterNode }, isPaused: boolean): void {
  const t = d.ctx.currentTime;
  d.duck.gain.setTargetAtTime(isPaused ? 0.35 : 1, t, 0.12);
  d.dull.frequency.setTargetAtTime(isPaused ? 700 : 20000, t, 0.12);
}

/** A chain for a one-shot heard at `p`: its level, the air's dulling and its pan, into `out`. */
function placed(ctx: AudioContext, out: AudioNode, ear: Ear, p: { x: number; y: number; z: number }, refM: number): AudioNode {
  const h = heardAt(ear, p, refM), g = ctx.createGain(), pan = ctx.createStereoPanner(), air = sfx.filter(ctx, 'lowpass', h.lowHz);
  g.gain.value = h.gain; pan.pan.value = h.pan;
  air.connect(pan).connect(g).connect(out);
  // Freed once its sound has ended (the longest one-shot is under 8 s).
  sfx.freeAfter(ctx, g, 8);
  return air;
}

/** The recorded clips, by name (src/audio/clips/*.ogg, inlined by the build as data URLs). */
const CLIPS: Record<string, string> = Object.fromEntries(Object.entries(import.meta.glob<string>('./clips/*.ogg', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.ogg$/g, ''), url]));
// Decoded as the page loads, so the first gun run or bomb never waits on its clip's decoding.
void preloadClips(CLIPS);

/** A strike's ripple: a blast within RIPPLE_S of the last of its size follows it (src/audio/blast.ts), the last's time by size. */
const RIPPLE_S = 0.3, ripple = new Map<string, number>();

/** The A-10's gun opening at `at`, `inS` from now: its rip, tight (its take's opening quiet skipped), heard with the
 * picture's muzzle fire, ahead of the rounds' hits (no travel delay added: the picture and the sound start together). */
function gunRip(ctx: AudioContext, b: Buses, ear: Ear, at: { x: number; y: number; z: number }, inS: number): void {
  playClip(ctx, placed(ctx, b.world, ear, at, 900), 'gun-a10-', { t: gunStartOf(ctx.currentTime, inS, latencyOf(ctx)), gain: 0.7, isTight: true });
}

/** A big blast hits: the music dips for about 400 ms at `t` so the explosion lands clear of it. */
function hitHard(b: Buses, t: number): void {
  const g = b.music.gain;
  g.setTargetAtTime(0.25, t, 0.01);
  g.setTargetAtTime(0.8, t + 0.4, 0.2);
}

/** Plays cue `c`. */
function play(ctx: AudioContext, b: Buses, ear: Ear, c: Cue, music: Music | null): void {
  note(c.kind);
  // A sound far off arrives late (its distance over the speed of sound): the flash, then the boom.
  const late = (p: { x: number; y: number; z: number }) => ctx.currentTime + Math.min(3, heardAt(ear, p, 1).distM / 343);
  switch (c.kind) {
    case 'impact': {
      const t = late(c.at) + (c.offsetS ?? 0), size = sizeOf(c.radius), isFollower = t - (ripple.get(size) ?? -Infinity) < RIPPLE_S;
      ripple.set(size, t);
      // A gun run's rounds land a few hundredths apart: every other one of a close pair is heard, the rip carries the rest.
      if (size === 'small' && isFollower && Math.random() < 0.5) break;
      blast(ctx, placed(ctx, b.world, ear, c.at, 500), c.radius, t, isFollower);
      if (size !== 'small' && !isFollower) hitHard(b, t);
      break;
    }
    case 'gunOpens': gunRip(ctx, b, ear, c.at, c.inS); break;
    case 'star': if (c.isMet) sfx.starMet(ctx, b.panel); else sfx.starFailed(ctx, b.panel); break;
    // A missile's launch: a real one recorded (src/audio/clips), the enemy's heavier launcher pitched down; its synthesis under it.
    case 'aaMissile': { const o = placed(ctx, b.world, ear, c.at, 400); sfx.aaMissile(ctx, o, late(c.at)); playClip(ctx, o, 'launch-', { t: late(c.at), rate: 0.7, gain: 0.6 }); break; }
    case 'knockedOut': cookOff(ctx, placed(ctx, b.world, ear, c.at, 400), late(c.at)); break;
    case 'ourShot': sfx.ourShot(ctx, placed(ctx, b.world, ear, c.at, 400), c.weapon, late(c.at)); break;
    case 'shotDown': sfx.shotDown(ctx, placed(ctx, b.world, ear, c.at, 500), late(c.at)); break;
    case 'crash': blast(ctx, placed(ctx, b.world, ear, c.at, 600), 70, late(c.at)); cookOff(ctx, placed(ctx, b.world, ear, c.at, 600), late(c.at) + 0.3); hitHard(b, late(c.at)); break;
    case 'ourMissile': { const o = placed(ctx, b.world, ear, c.at, 400); if (!playClip(ctx, o, 'launch-', { t: late(c.at), gain: 0.6 })) sfx.ourShot(ctx, o, 'tow', late(c.at)); break; }
    case 'battery': {
      // The guns beyond the map: their recorded report, dulled by the distance, over the synthesised thud.
      sfx.battery(ctx, b.world, c.heavy);
      const far = sfx.filter(ctx, 'lowpass', c.heavy ? 700 : 1000); far.connect(b.world); sfx.freeAfter(ctx, far, 6);
      playClip(ctx, far, 'fire-arty-', { rate: c.heavy ? 0.8 : 1, gain: c.heavy ? 0.55 : 0.45 });
      break;
    }
    // The HUD's moments (the UI expert's table, pause-README.md 2): each its one sound, timed to its motion.
    case 'earned': earn(ctx, b.panel, c.amount); break;
    case 'bought': sfx.purchase(ctx, b.panel); break;
    case 'ready': if (!playClip(ctx, b.panel, 'shelf-ready')) sfx.relay(ctx, b.panel); break;
    case 'positionHit': if (c.share <= 0) sfx.alarm(ctx, b.panel, c.share); else sfx.positionHit(ctx, b.panel); break;
    case 'countdown': sfx.clockTick(ctx, b.panel, c.left <= 3); break;
    case 'waveBeaten': sfx.waveBeaten(ctx, b.panel); break;
    case 'pause': sfx.pause(ctx, b.panel, c.isPaused); break;
    // The battle lost: the score's stinger (the endless battle has no result screen to give it).
    case 'lost': if (music) music.sting(false); else sfx.lost(ctx, b.panel); break;
    // The paratroopers (src/audio/para.ts): a canopy cracking open, a team's thump on its roof, a held house's flag.
    case 'canopyOpens': canopySnap(ctx, placed(ctx, b.world, ear, c.at, 250), late(c.at)); break;
    case 'touchdown': touchdown(ctx, placed(ctx, b.world, ear, c.at, 200), late(c.at)); break;
    case 'flagUp': flagUp(ctx, placed(ctx, b.world, ear, c.at, 200), late(c.at)); break;
  }
}

/** Each aircraft in the air heard by its engines: voices made as they come, set, and freed as they go. */
function hearPlanes(ctx: AudioContext, out: AudioNode, ear: Ear, s: Snapshot, planes: Map<string, { voice: EngineVoice; dist: number }>, dt: number): void {
  const seen = new Set<string>();
  for (const a of s.aircraft) {
    const sound = ENGINE_SOUNDS[a.model ?? ''] ?? ENGINE_SOUNDS.f16!;
    if (a.health <= 0) continue;
    seen.add(a.id);
    const h = heardAt(ear, a, sound.refM);
    let p = planes.get(a.id);
    if (!p) planes.set(a.id, p = { voice: new EngineVoice(ctx, sound, out), dist: h.distM });
    // The game's own seconds: its speed never pitches an engine.
    const pitch = s.clock.isPaused ? 1 : dopplerOf(p.dist, h.distM, dt);
    p.dist = h.distM;
    p.voice.set(h.gain, h.pan, h.lowHz, pitch);
  }
  for (const [id, p] of planes) if (!seen.has(id)) { p.voice.stop(); planes.delete(id); }
}

/** The canopies in the air as one flutter: the nearest one's level and pan (silent while none glides or paused). */
function hearCanopies(ear: Ear, s: Snapshot, voice: EngineVoice): void {
  let best: ReturnType<typeof heardAt> | null = null;
  if (!s.clock.isPaused) for (const d of s.para?.drops ?? []) {
    const at = canopyAt(d, s.clock.time), h = at ? heardAt(ear, at, ENGINE_SOUNDS.canopy!.refM) : null;
    if (h && (!best || h.gain > best.gain)) best = h;
  }
  voice.set(best?.gain ?? 0, best?.pan ?? 0, best?.lowHz ?? 18000, 1, 0.3);
}

/** The enemy columns as one bed: every running vehicle's level summed (by power), panned to where most of it is. */
function hearColumns(ear: Ear, s: Snapshot, voice: EngineVoice): void {
  let power = 0, pan = 0, low = 0;
  for (const u of s.units) {
    if (u.side === 'ours' || u.health <= 0 || u.speed <= 0) continue;
    const h = heardAt(ear, u, ENGINE_SOUNDS.column!.refM), e = h.gain * h.gain;
    power += e; pan += h.pan * e; low += h.lowHz * e;
  }
  // The columns are a bed under everything, not its top: held low (the full mix's measure, 2026-11-26).
  voice.set(Math.min(0.3, 0.4 * Math.sqrt(power)), power > 0 ? pan / power : 0, power > 0 ? low / power : 2000, 1, 0.3);
}

/** The anti-aircraft guns firing, heard from the nearest of them. */
function hearGuns(ear: Ear, s: Snapshot, voice: EngineVoice): void {
  let best = null as ReturnType<typeof heardAt> | null;
  for (const g of s.aaGuns) { const h = heardAt(ear, g.from, ENGINE_SOUNDS.aaGun!.refM); if (!best || h.gain > best.gain) best = h; }
  if (best && !s.clock.isPaused) voice.set(best.gain, best.pan, best.lowHz, 1, 0.02);
  else voice.set(0, 0, 2000, 1, 0.05);
}
