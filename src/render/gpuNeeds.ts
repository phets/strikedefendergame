/**
 * What the game asks of the browser's GPU (docs/HOUSE-RULES.md: WebGPU required, no fallback; the engine track's
 * step 0). The required features and limits are what the look's techniques rest on: BC-compressed textures (every
 * Windows GPU reads them), ground and tree texture arrays, 2D textures as large as an area's material maps, and
 * buffers big enough for a forest's instances. The optional ones are used where present: GPU timings, and drawing a
 * forest from arguments a compute pass writes. Pure: it reads what an adapter reports and says what is short.
 *
 * @module
 */

/** The features a GPU must have. */
export const REQUIRED_FEATURES: readonly string[] = ['texture-compression-bc'];
/** The features used where present: our own GPU timings, and indirect draws with a first instance (the trees' GPU
 * culling; without it, the CPU culls per chunk). */
export const OPTIONAL_FEATURES: readonly string[] = ['timestamp-query', 'indirect-first-instance'];

/** The least each limit must be (WebGPU's own names). */
export const REQUIRED_LIMITS: Readonly<Record<string, number>> = {
  maxTextureDimension2D: 8192,
  maxTextureArrayLayers: 256,
  maxStorageBufferBindingSize: 128 * 1024 * 1024,
  maxBufferSize: 256 * 1024 * 1024,
};

/** What an adapter reports, as far as this reads it. */
export interface AdapterReport { features: Iterable<string>; limits: Record<string, number> }

/** What adapter `a` falls short of: each missing feature, and each limit below what the game needs (empty: it can
 * run the game). */
export function gpuShortfall(a: AdapterReport): string[] {
  const has = new Set(a.features), out: string[] = [];
  for (const f of REQUIRED_FEATURES) if (!has.has(f)) out.push(`feature ${f}`);
  for (const [name, least] of Object.entries(REQUIRED_LIMITS)) {
    const got = a.limits[name] ?? 0;
    if (got < least) out.push(`${name} ${got} (needs ${least})`);
  }
  return out;
}

/** The limits to ask the device for: the game's needs, never more than the adapter offers (a device asked for more
 * than its adapter has is refused). */
export function limitsToAsk(a: AdapterReport): Record<string, number> {
  return Object.fromEntries(Object.entries(REQUIRED_LIMITS).map(([k, v]) => [k, Math.min(Math.max(v, 0), a.limits[k] ?? v)]));
}
