/**
 * The load profile's sums (in the strike video game; tools/loadProfile.mjs): a sampled CPU profile charged to the game's
 * modules and to the library or native work at each sample's top, a trace's threads' busy time and the page thread's long
 * tasks with what filled them, and the breakdown written as markdown.
 *
 * @module
 */

/** A frame's library bucket, from its address and name (the work at a sample's top). */
function bucketOf(cf) {
  const { functionName: name, url } = cf;
  if (name === '(idle)') return 'idle';
  if (name === '(program)') return 'native (program: the browser\'s own work, GPU submits, layout)';
  if (name === '(garbage collector)') return 'garbage collector';
  if (name === '(root)') return 'root';
  if (/GLTFLoader/.test(url)) return 'three: glTF parse (GLTFLoader)';
  if (/KTX2Loader|basis/.test(url)) return 'three: KTX2 (main-thread side)';
  if (/meshopt/.test(url)) return 'three: meshopt (main-thread side)';
  if (/BufferGeometryUtils/.test(url)) return 'three: BufferGeometryUtils';
  // (In vite's dev server three is pre-bundled into node_modules/.vite/deps/chunk-*.js.)
  if (/three|\.vite\/deps\/chunk-/.test(url)) return 'three: renderer and nodes';
  if (/\/src\//.test(url)) return `game: ${moduleOf(url).split('/').slice(0, 3).join('/')}`;
  if (!url) return `native: ${name || '(anonymous)'}`;
  return `other: ${url.replace(/^.*\//, '').slice(0, 40)}`;
}

/** The game's module of an address (src/...), or ''. */
function moduleOf(url) {
  const m = /\/(src\/[^?#]+)/.exec(url);
  return m ? m[1] : '';
}

/** Three's functions that say what three was doing, nearest the top first (its frame names in the dev build). */
const THREE_WORK = [
  [/WGSLNodeBuilder|NodeBuilder|build$|^build|analyze|generate|setup|flowNode|getNodeType|NodeMaterial/, 'node building (shaders written)'],
  [/createRenderPipeline|createProgram|_createPipeline|Pipelines|getForRender|createComputePipeline/, 'pipelines asked for'],
  [/updateBuffer|createBuffer|writeBuffer|updateTexture|createTexture|_upload|Textures|Attributes|updateAttribute/, 'GPU uploads'],
  [/computeBoundingSphere|computeBoundingBox|computeVertexNormals|updateMatrixWorld/, 'bounds and matrices'],
  [/renderObject|_renderObjectDirect|_projectObject|RenderObjects|RenderList|Bindings/, 'render objects and draws'],
];

/** What three was doing at a sample: the first of THREE_WORK found from the stack's top down (to the first game frame). */
function threeWorkOf(stack) {
  for (const cf of stack) {
    if (/\/src\//.test(cf.url)) break;
    for (const [re, what] of THREE_WORK) if (re.test(cf.functionName)) return what;
  }
  return 'other';
}

/** The profile's samples charged (ms): by bucket (the top's library), by the game's module nearest the top, the
 * game's functions with everything under them (inclusive), the top functions by their own time, and three's work. */
export function chargeSamples(profile) {
  const byId = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v);
  const bucket = new Map(), module = new Map(), self = new Map(), inclusive = new Map(), three = new Map(), pair = new Map();
  let total = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const ms = (profile.timeDeltas[i] ?? 0) / 1000, leaf = byId.get(profile.samples[i]);
    if (!leaf) continue;
    const stack = [];
    for (let id = leaf.id; id !== undefined; id = parent.get(id)) stack.push(byId.get(id).callFrame);
    const b = bucketOf(leaf.callFrame);
    if (b === 'idle' || b === 'root') { add(bucket, b, ms); continue; }
    total += ms;
    add(bucket, b, ms);
    const app = stack.find(cf => moduleOf(cf.url));
    const mod = app ? moduleOf(app.url) : '(no game frame)';
    add(module, mod, ms);
    add(pair, `${mod} | ${b}`, ms);
    add(self, `${leaf.callFrame.functionName || '(anonymous)'} ${leaf.callFrame.url.replace(/^.*\//, '').replace(/\?.*$/, '')}:${leaf.callFrame.lineNumber + 1}`, ms);
    if (b.startsWith('three: renderer')) add(three, threeWorkOf(stack), ms);
    const seen = new Set();
    for (const cf of stack) {
      const m = moduleOf(cf.url);
      if (!m) continue;
      const key = `${cf.functionName || '(anonymous)'} ${m}`;
      if (seen.has(key)) continue;
      seen.add(key);
      add(inclusive, key, ms);
    }
  }
  const top = (m, n = 40) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);
  return { busyMs: Math.round(total), bucket: top(bucket, 60), module: top(module, 50), pair: top(pair, 50), self: top(self, 50), inclusive: top(inclusive, 80), three: top(three) };
}

/** The trace's threads: names by pid:tid, and each thread's top-level task time (ms), busiest first. */
export function threadBusy(events) {
  const names = threadNames(events), busy = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || !e.dur || !isTopTask(e)) continue;
    const k = `${e.pid}:${e.tid}`;
    busy.set(k, (busy.get(k) ?? 0) + e.dur / 1000);
  }
  return [...busy].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, ms]) => ({ thread: names.get(k) ?? k, ms: Math.round(ms) }));
}

/** Whether a trace event is a thread's top-level task. */
function isTopTask(e) {
  return e.name === 'ThreadControllerImpl::RunTask' || e.name === 'RunTask' || e.name === 'ThreadPool_RunTask';
}

/** The trace's thread names, `<process> / <thread>`, by pid:tid. */
function threadNames(events) {
  const proc = new Map(), names = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'process_name') proc.set(e.pid, e.args.name);
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, `${proc.get(e.pid) ?? e.pid} / ${e.args.name}`);
  return names;
}

/** The page's thread (the busiest renderer main thread): its long tasks (over 50 ms) with the named work inside
 * them, and its named work summed over the load (ms; nested events counted in each name). */
export function longTasks(events) {
  const names = threadNames(events), mains = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || !e.dur || !isTopTask(e)) continue;
    const k = `${e.pid}:${e.tid}`;
    if (/CrRendererMain/.test(names.get(k) ?? '')) mains.set(k, (mains.get(k) ?? 0) + e.dur);
  }
  const main = [...mains].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!main) return { tasks: [], named: [] };
  const own = events.filter(e => `${e.pid}:${e.tid}` === main && e.ph === 'X' && e.dur).sort((a, b) => a.ts - b.ts);
  const t0 = own[0]?.ts ?? 0, named = new Map(), tasks = [];
  for (const e of own) if (!isTopTask(e)) named.set(e.name, (named.get(e.name) ?? 0) + e.dur / 1000);
  for (let k = 0; k < own.length; k++) {
    const t = own[k];
    if (!isTopTask(t) || t.dur < 50000) continue;
    const inside = new Map();
    for (let j = k + 1; j < own.length && own[j].ts < t.ts + t.dur; j++) { const e = own[j]; if (!isTopTask(e) && e.ts + e.dur <= t.ts + t.dur) inside.set(e.name, (inside.get(e.name) ?? 0) + e.dur / 1000); }
    tasks.push({ atMs: Math.round((t.ts - t0) / 1000), ms: Math.round(t.dur / 1000), inside: [...inside].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [k, Math.round(v)]) });
  }
  return { tasks, named: [...named].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => [k, Math.round(v)]) };
}

/** The breakdown as markdown. */
export function writeBreakdown(r) {
  const rows = (list, head) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...list.map(x => `| ${x.join(' | ')} |`)].join('\n');
  const gaps = r.gaps ?? [], loading = gaps.filter(g => g[1] <= r.readyAtMs);
  const slow = loading.filter(g => g[0] > 20), worst = [...loading].sort((a, b) => b[0] - a[0]).slice(0, 15);
  const long = r.longTasks ?? [], longSum = long.reduce((s, t) => s + t[1], 0);
  const fetched = (r.resources ?? []).reduce((s, x) => s + x.bytes, 0);
  return `# Load profile (${r.mode}, ${r.size}${r.query ? `, ?${r.query}` : ''})

- Ready (\`__table.ready\`, gameReady) at **${r.readyAtMs} ms** of the page's clock (wall ${r.wallMs} ms).
- Frames before ready: ${loading.length}; over 20 ms: ${slow.length}, ${Math.round(slow.reduce((s, g) => s + g[0], 0))} ms in all; worst ${worst[0]?.[0] ?? 0} ms.
- Long tasks (over 50 ms): ${long.length}, ${longSum} ms in all; the longest ${Math.max(0, ...long.map(t => t[1]))} ms.
- Page thread busy (sampled, not idle): ${r.charged.busyMs} ms. Files fetched: ${(r.resources ?? []).length}, ${(fetched / 1e6).toFixed(1)} MB.
- World stages (ms from the world's start): ${JSON.stringify(r.stages)}
- First seen on the page's clock (ms): ${JSON.stringify(r.seenAt)}
- The woods took the trees started ahead: ${r.treesAhead}

## The page thread's time by what was at the top of the stack (ms)
${rows(r.charged.bucket, ['work', 'ms'])}

## Three's own time by what it was doing (ms)
${rows(r.charged.three, ['work', 'ms'])}

## By the game's module nearest the top (ms)
${rows(r.charged.module, ['module', 'ms'])}

## Module x work (ms)
${rows(r.charged.pair, ['module | work', 'ms'])}

## The game's functions, everything under them (ms)
${rows(r.charged.inclusive, ['function', 'ms'])}

## Top functions by their own time (ms)
${rows(r.charged.self, ['function', 'ms'])}

## Threads' task time (trace, ms)
${rows(r.threads.map(t => [t.thread, t.ms]), ['thread', 'ms'])}

## The page thread's named work (trace, ms; nested names counted in each)
${rows(r.traceLong.named, ['event', 'ms'])}

## The longest frames before ready (ms, at ms, phase)
${rows(worst, ['gap', 'at', 'phase'])}

## Long tasks over 50 ms (trace: at ms from the trace's start, ms, the named work inside)
${rows(r.traceLong.tasks.map(t => [t.atMs, t.ms, t.inside.map(([k, v]) => `${k} ${v}`).join(', ')]), ['at', 'ms', 'inside'])}
`;
}
