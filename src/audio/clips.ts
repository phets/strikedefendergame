/**
 * The recorded clips (a video game's audio): real explosions and the A-10's gun, public-domain recordings from
 * Wikimedia Commons, cut and cleaned (src/audio/clips/CREDITS.md). Decoded once, as the page loads (an AudioBuffer
 * plays in any context), so none waits on its decoding when it is first needed; a sound asks for a family by its
 * name's prefix ("boom-", "gun-a10-") and gets one of its takes, so repeats vary. Until they are decoded the sounds
 * play their synthesis alone.
 *
 * @module
 */

/** The decoded clips, by sample rate and name (shared by every context of that rate: one decoded at another rate
 * would play resampled, its peaks a little off). */
const DECODED = new Map<string, AudioBuffer>();
/** Each clip's decoding under way, by sample rate and name, so a clip is decoded once a rate. */
const DECODING = new Map<string, Promise<void>>();
/** Each take's onset, s: where its sound begins after the quiet its recording opens with. */
const ONSETS = new WeakMap<AudioBuffer, number>();

/** Decodes the clips at `urls` (name to URL) with `ctx`; resolves once all are in (each decoded only once). */
export async function loadClips(ctx: BaseAudioContext, urls: Readonly<Record<string, string>>): Promise<void> {
  await Promise.all(Object.entries(urls).map(([name, url]) => {
    const key = `${ctx.sampleRate}/${name}`;
    let p = DECODING.get(key);
    if (!p) {
      p = (async () => { DECODED.set(key, await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())); })();
      DECODING.set(key, p);
    }
    return p;
  }));
}

/** Decodes the clips at `urls` as the page loads, before any audio context exists (a silent offline one decodes them). */
export function preloadClips(urls: Readonly<Record<string, string>>): Promise<void> {
  if (typeof OfflineAudioContext === 'undefined') return Promise.resolve();
  // At the usual output rate (a device at another rate decodes its own as the audio starts).
  return loadClips(new OfflineAudioContext(1, 1, 48000), urls);
}

/** The takes of family `prefix` decoded at `ctx`'s rate (none until loaded). */
export function takesOf(ctx: BaseAudioContext, prefix: string): AudioBuffer[] {
  const at = `${ctx.sampleRate}/${prefix}`;
  // In name order (not the order their decoding finished), so a take's number is always the same recording.
  return [...DECODED.entries()].filter(([n]) => n.startsWith(at)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, b]) => b);
}

/** Where take `buf`'s sound begins, s: the first 10 ms whose level reaches a tenth of its peak. */
export function onsetOf(buf: AudioBuffer): number {
  const known = ONSETS.get(buf);
  if (known !== undefined) return known;
  const x = buf.getChannelData(0), w = Math.max(1, Math.round(buf.sampleRate * 0.01));
  let peak = 0;
  for (let k = 0; k < x.length; k++) peak = Math.max(peak, Math.abs(x[k]!));
  let at = 0;
  for (let k = 0; k + w <= x.length; k += w) {
    let sum = 0;
    for (let j = k; j < k + w; j++) sum += x[j]! * x[j]!;
    if (Math.sqrt(sum / w) >= peak * 0.1) { at = k / buf.sampleRate; break; }
  }
  ONSETS.set(buf, at);
  return at;
}

/** Where take `buf` is loudest, s: the middle of its loudest 50 ms. */
export function peakOf(buf: AudioBuffer): number {
  const x = buf.getChannelData(0), w = Math.max(1, Math.round(buf.sampleRate * 0.05));
  let best = 0, at = 0;
  for (let k = 0; k + w <= x.length; k += w) {
    let sum = 0;
    for (let j = k; j < k + w; j++) sum += x[j]! * x[j]!;
    if (sum > best) { best = sum; at = k + w / 2; }
  }
  return at / buf.sampleRate;
}

/** Plays one take of family `prefix` into `out` at `t`, at playback `rate` and `gain`; with `isTight` its opening quiet
 * is skipped, so its sound begins at `t`. False if none is loaded. */
export function playClip(ctx: BaseAudioContext, out: AudioNode, prefix: string, o: { t?: number; rate?: number; gain?: number; take?: number; isTight?: boolean } = {}): boolean {
  const takes = takesOf(ctx, prefix);
  if (takes.length === 0) return false;
  const buf = takes[(o.take ?? Math.floor(Math.random() * takes.length)) % takes.length]!;
  const src = ctx.createBufferSource(), g = ctx.createGain(), t = o.t ?? ctx.currentTime;
  src.buffer = buf; src.playbackRate.value = o.rate ?? 1; g.gain.value = o.gain ?? 1;
  src.connect(g).connect(out);
  // A start already past (a late frame) begins that far into the take, so it ends where it would have.
  const lateS = Math.max(0, ctx.currentTime - t), from = (o.isTight ? onsetOf(buf) : 0) + lateS * (o.rate ?? 1);
  src.start(Math.max(t, ctx.currentTime), Math.min(from, buf.duration));
  src.onended = () => g.disconnect();
  return true;
}

/** The device's delay from a sound scheduled to its being heard, s (the context's base and output latency; a laptop's
 * integrated audio reports tens to hundreds of milliseconds). */
export function latencyOf(ctx: { baseLatency?: number; outputLatency?: number }): number {
  const s = (ctx.baseLatency ?? 0) + (ctx.outputLatency ?? 0);
  return Number.isFinite(s) ? Math.max(0, Math.min(0.5, s)) : 0;
}

/** When the gun's sound is started on the audio clock, `now` the clock, `inS` the time left until the gun opens and
 * `latencyS` the device's: early by the latency, so it is heard as the muzzle fire starts (never before now). */
export function gunStartOf(now: number, inS: number, latencyS: number): number {
  return now + inS - latencyS;
}
