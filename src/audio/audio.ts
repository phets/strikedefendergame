/**
 * The game's audio (a video game): one Web Audio context, started on the player's first press or key (browsers allow
 * sound only then), with its buses: the world's effects, the music and the panels' sounds, mixed into
 * the master and through a limiter. Each frame it is handed the snapshot the picture draws (src/render/view.ts) and
 * hears it from the camera (src/audio/hearing.ts): the aircraft's engines, the columns, the guns, the canopies gliding, the one-shots of
 * what began this frame (found by src/audio/soundCues.ts, each played by its row in src/audio/cueSounds.ts). A pause
 * ducks and dulls everything but the panels' own sounds; the game's speed never pitches a voice. M mutes; - and = set the volume; both are kept in this browser. It decides nothing.
 *
 * @module
 */
import { playTableMove } from './tableMove';
import type { Snapshot } from '../contract/snapshot';
import { SoundCues } from './soundCues';
import { playCue, type Buses } from './cueSounds';
import { heardLog, noteHeard } from './heard';
import { EngineVoice, ENGINE_SOUNDS } from './engines';
import { dopplerOf, earOf, heardAt, type Ear } from './hearing';
import * as sfx from './sfx';
import { loadClips, playClip, preloadClips, takesOf } from './clips';
import { clickOf, playLatch } from './clicks';
import { beatOf, unlockSound } from './unlock';
import { dangerOf, Music } from './music';
import { onNearMiss } from '../render/nearMiss';
import { RadioQueue } from './radioQueue';
import { clipsFor, makeRadioSet, pickOf, VOICE_URLS, type RadioEventLike, type RadioOut } from './radioVoice';
import { pageFlags } from '../game/pageFlags';
import { WatchSound } from './watch';
import { canopyAt } from './para';
import { audioKeys } from './audioKeys';
import { bindKeys } from '../ui/keymap';
import { onStrike } from '../contract/events';

/** Where the player's volume and mute are kept. */
const KEPT = 'strike.audio';

/** The audio, once made: hear each frame, and set the volume. */
interface GameAudio {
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
function makeBuses(ctx: AudioContext): { buses: Buses; master: GainNode; duck: GainNode; dull: BiquadFilterNode } {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6; limiter.knee.value = 3; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.2;
  const master = ctx.createGain(), duck = ctx.createGain(), dull = sfx.makeFilter(ctx, 'lowpass', 20000);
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
  type Made = { ctx: AudioContext; buses: Buses; master: GainNode; duck: GainNode; dull: BiquadFilterNode };
  let started: Made | null = null;
  const setMaster = () => { if (started) started.master.gain.setTargetAtTime(kept.isMuted ? 0 : kept.volume, started.ctx.currentTime, 0.05); };
  const keep = () => { try { localStorage.setItem(KEPT, JSON.stringify(kept)); } catch { /* not kept in this browser */ } };
  /** The context and its buses made, the clips loading: nothing played until the audio is started (`started`). */
  let made: Made | null = null;
  const make = (): Made => {
    if (!made) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      made = { ctx, ...makeBuses(ctx) };
      void loadClips(ctx, CLIPS);
      void loadClips(ctx, VOICE_URLS);
    }
    return made;
  };
  /** The audio started (a press or a key: browsers allow sound only then). */
  const start = () => {
    const now = started ?? make(), ctx = now.ctx;
    if (!started) {
      started = now; setMaster();
      radioSet = makeRadioSet(ctx, now.buses.radio, pageFlags().radio);
      // The music keeps time on its own clock, also on screens with no frames (the chapter's).
      music = new Music(ctx, now.buses.music); applyScreen();
      setInterval(() => { if (ctx.state === 'running') music?.tick(); }, 100);
    }
    if (ctx.state === 'suspended') void ctx.resume();
  };
  // (The context made at once, behind the loading screen: the page's first AudioContext takes 50-340 ms of the main
  // thread to make (headless Chrome on the 3070), and made at the first press, it held that frame 220-260 ms
  // (smoke:owner, 2026-12-12). Nothing plays on it before the press starts it.)
  make();
  // For the headless checks only: what was played, and the context and buses once started (the mix recordings).
  (window as { __audio?: unknown }).__audio = { heard: heardLog, get started() { return started; } };
  // A press starts the audio, and the panels' presses click (src/audio/clicks.ts).
  window.addEventListener('pointerdown', e => {
    start();
    const c = clickOf(e.target as Element | null), d = started;
    if (!c || !d) return;
    noteHeard(`click:${c}`);
    if (c === 'refused') sfx.playDenied(d.ctx, d.buses.panel);
    else playLatch(d.ctx, d.buses.panel, c === 'tile');
  }, { capture: true });
  // A store or round seated on the unit shelf as its unit reloads (src/ui/shelf/shelf.ts): the rack's click (Sound's
  // recorded take, quiet; a latch's tick until it is in).
  onStrike('strike:seat', () => { if (!started) return; noteHeard('seat'); if (!playClip(started.ctx, started.buses.panel, 'shelf-seat', { gain: 0.2 })) playLatch(started.ctx, started.buses.panel, true); });
  // A call refused over a vehicle under forest (src/game/app.ts): the panels' refusal, at the press.
  onStrike('strike:refused', () => { if (started) { noteHeard('click:refused'); sfx.playDenied(started.ctx, started.buses.panel); } });
  // A chapter's sand map rising out of the endless table or sinking back (src/ui/table/tableInput.ts): the table's
  // mechanism, recorded (src/audio/tableMove.ts).
  onStrike('strike:table', d => { if (started) { noteHeard(`table-${d.move}`); playTableMove(started.ctx, started.buses.panel, d.move); } });
  // A chapter's dossier unlocking on the chooser (src/ui/table/tableSeats.ts): its beat's sounds (src/audio/unlock.ts).
  onStrike('strike:unlock', detail => { if (started) { noteHeard('unlock'); unlockSound(started.ctx, started.buses.panel, beatOf(detail)); } });
  bindKeys('audio', audioKeys({
    start, kept, keep: () => { setMaster(); keep(); },
    latch: kind => { if (!started) return; noteHeard(`click:${kind}`); playLatch(started.ctx, started.buses.panel, kind === 'tile'); },
  }));

  // The radio: its queue (told battle time and speed, it waits in real time), the set it plays through, the clip said last by each speaker.
  const radioQ = new RadioQueue<{ e: RadioEventLike; missionId: string }>(), lastClip = new Map<string, string>();
  let radioSet: RadioOut | null = null;
  // The stopwatch: its presses heard as the page's strike:watch events, its escapement ticked each frame (src/audio/watch.ts).
  const watch = new WatchSound(() => started && { ctx: started.ctx, bus: started.buses.panel }, window, noteHeard);
  const cues = new SoundCues(), planes = new Map<string, { voice: EngineVoice; dist: number }>();
  let column: EngineVoice | null = null, guns: EngineVoice | null = null, canopy: EngineVoice | null = null, lastT = 0, wasPaused = false, lastSpeed = 1;
  // A chunk of debris thrown at the camera (the picture's, src/render/nearMiss.ts): its whoosh, loudest as it passes
  // (its game time on the sound's clock, early by the device's latency), panned to its side; none while paused.
  onNearMiss(e => {
    if (!started || started.ctx.state !== 'running' || wasPaused) return;
    const ctx = started.ctx, latencyS = Math.min(0.5, (ctx.baseLatency ?? 0) + (ctx.outputLatency ?? 0));
    sfx.playWhoosh(ctx, started.buses.world, e.side, sfx.soundTimeOf(ctx.currentTime, e.passAt, lastT, lastSpeed, latencyS));
  });
  /** Starts the radio's next line at battle time `atS`, if one is due: a clip of it (never the one its speaker said
   * last), the world ducked 4 dB under it; a line with no clip is passed over. */
  const speak = (ctx: AudioContext, buses: Buses, atS: number) => {
    const set = radioSet;
    if (!set) return;
    for (let tries = 0; tries < 8; tries++) {
      const n = radioQ.next(atS, set.isSpeaking, lastSpeed);
      if (!n) return;
      const { e, missionId } = n.line.event, clip = pickOf(clipsFor(e, missionId, f => takesOf(ctx, f).length > 0), lastClip.get(n.line.speaker) ?? null);
      const buf = clip ? takesOf(ctx, clip.file)[0] : undefined;
      if (!clip || !buf) { radioQ.ended(-Infinity); continue; }
      lastClip.set(n.line.speaker, clip.file); noteHeard(`radio:${clip.id}`);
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
    denied() { if (started) sfx.playDenied(started.ctx, started.buses.panel); },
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
      for (const c of found) playCue(ctx, buses, ear, c, music);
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

/** A result's moment (pause-README 2.7 and 2.8): won, the sting, the WON stamp at 1350 ms and a ping for each star
 * every 350 ms after; lost, the falling sting and the LOST stamp at 1550 ms, no stars. */
function resultMoment(ctx: AudioContext, out: AudioNode, music: Music | null, won: boolean, stars: number): void {
  const atS = ctx.currentTime;
  music?.sting(won, stars);
  sfx.playStamp(ctx, out, atS + (won ? 1.35 : 1.55));
  if (won) for (let k = 0; k < stars; k++) sfx.playStarPing(ctx, out, k, atS + 1.35 + 0.35 * (k + 1));
}

/** A pause ducks and dulls the world, and the music (the panels' sounds stay clear). */
function pauseMix(d: { ctx: AudioContext; duck: GainNode; dull: BiquadFilterNode }, isPaused: boolean): void {
  const atS = d.ctx.currentTime;
  d.duck.gain.setTargetAtTime(isPaused ? 0.35 : 1, atS, 0.12);
  d.dull.frequency.setTargetAtTime(isPaused ? 700 : 20000, atS, 0.12);
}

/** The recorded clips, by name (src/audio/clips/*.ogg, inlined by the build as data URLs). */
const CLIPS: Record<string, string> = Object.fromEntries(Object.entries(import.meta.glob<string>('./clips/*.ogg', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.ogg$/g, ''), url]));
// Decoded as the page loads, so the first gun run or bomb never waits on its clip's decoding.
void preloadClips(CLIPS);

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

/** The canopies in the air as one flutter: the nearest one's level and pan (silent while none glides, or paused). */
function hearCanopies(ear: Ear, s: Snapshot, voice: EngineVoice): void {
  let best: ReturnType<typeof heardAt> | null = null;
  if (!s.clock.isPaused) for (const d of s.para?.drops ?? []) {
    const at = canopyAt(d, s.clock.time), h = at ? heardAt(ear, at, ENGINE_SOUNDS.canopy!.refM) : null;
    if (h && (!best || h.gain > best.gain)) best = h;
  }
  voice.set(best?.gain ?? 0, best?.pan ?? 0, best?.lowHz ?? 18000, 1, 0.3);
}

/** The anti-aircraft guns firing, heard from the nearest of them. */
function hearGuns(ear: Ear, s: Snapshot, voice: EngineVoice): void {
  let best = null as ReturnType<typeof heardAt> | null;
  for (const g of s.aaGuns) { const h = heardAt(ear, g.from, ENGINE_SOUNDS.aaGun!.refM); if (!best || h.gain > best.gain) best = h; }
  if (best && !s.clock.isPaused) voice.set(best.gain, best.pan, best.lowHz, 1, 0.02);
  else voice.set(0, 0, 2000, 1, 0.05);
}
