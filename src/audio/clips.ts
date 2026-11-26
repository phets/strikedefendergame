/**
 * The recorded clips (a video game's audio): real explosions and the A-10's gun, public-domain recordings from
 * Wikimedia Commons, cut and cleaned (src/audio/clips/CREDITS.md). Decoded once per audio context; a sound asks for a
 * family by its name's prefix ("boom-", "gun-a10-") and gets one of its takes, so repeats vary. Until they are decoded
 * (a moment after the audio starts) the sounds play their synthesis alone.
 *
 * @module
 */

/** Each context's decoded clips, by name. */
const DECODED = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

/** Decodes the clips at `urls` (name to URL) for `ctx`; resolves once all are in. */
export async function loadClips(ctx: BaseAudioContext, urls: Readonly<Record<string, string>>): Promise<void> {
  const into = DECODED.get(ctx) ?? new Map<string, AudioBuffer>();
  DECODED.set(ctx, into);
  await Promise.all(Object.entries(urls).map(async ([name, url]) => {
    const bytes = await (await fetch(url)).arrayBuffer();
    into.set(name, await ctx.decodeAudioData(bytes));
  }));
}

/** The takes of family `prefix` decoded for `ctx` (none until loaded). */
export function takesOf(ctx: BaseAudioContext, prefix: string): AudioBuffer[] {
  return [...(DECODED.get(ctx)?.entries() ?? [])].filter(([n]) => n.startsWith(prefix)).map(([, b]) => b);
}

/** Plays one take of family `prefix` into `out` at `t`, at playback `rate` and `gain`; false if none is loaded. */
export function playClip(ctx: BaseAudioContext, out: AudioNode, prefix: string, o: { t?: number; rate?: number; gain?: number; take?: number } = {}): boolean {
  const takes = takesOf(ctx, prefix);
  if (takes.length === 0) return false;
  const buf = takes[(o.take ?? Math.floor(Math.random() * takes.length)) % takes.length]!;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf; src.playbackRate.value = o.rate ?? 1; g.gain.value = o.gain ?? 1;
  src.connect(g).connect(out);
  src.start(o.t ?? ctx.currentTime);
  src.onended = () => g.disconnect();
  return true;
}
