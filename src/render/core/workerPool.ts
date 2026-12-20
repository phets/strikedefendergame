/**
 * The load's worker pool (in the strike video game; the owner, 2026-12-20: the load's work off the page's thread): a few
 * workers (jobWorker.ts) made on the first job, sized from the machine's cores, each job sent to the least busy one.
 * A job's buffers go over and come back transferred, not copied. Where no worker can be made, or one fails, the job
 * runs on the page's thread instead (the caller's own path: `offThread` rejects and the caller falls back), so the
 * game loads the same either way, a little slower.
 *
 * @module
 */
import type { JobAsk, JobName, JobValue } from './jobs';
// (The worker's code inlined in the page, as text: a page opened from disk can load no file of its own.)
import JobWorker from './jobWorker?worker&inline';

/** A worker of the pool and how many of its jobs are out. */
interface Member { worker: Worker; out: number }

/** The pool once made (null: none can be made on this page, or one failed), and the answers awaited by job number. */
let pool: Member[] | null | undefined;
const waiting = new Map<number, { done: (v: unknown) => void; fail: (e: Error) => void }>();
let next = 0;

/** How many workers: half the machine's cores, between 1 and 4 (the KTX2 loader's four and meshopt's two run beside
 * them, and the GPU process's shader compilers). */
function poolSize(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  return Math.max(1, Math.min(4, Math.floor(cores / 2)));
}

/** The pool, made on the first job. */
function poolOf(): Member[] | null {
  if (pool !== undefined) return pool;
  if (typeof Worker === 'undefined') return (pool = null);
  try {
    pool = Array.from({ length: poolSize() }, () => {
      const m: Member = { worker: new JobWorker(), out: 0 };
      m.worker.onmessage = (e: MessageEvent<{ id: number; value?: unknown; error?: string }>) => {
        const w = waiting.get(e.data.id);
        if (!w) return;
        waiting.delete(e.data.id);
        m.out--;
        if (e.data.error !== undefined) w.fail(new Error(e.data.error));
        else w.done(e.data.value);
      };
      // (A worker that fails: the pool given up, every job out fails, and the callers run theirs on the page.)
      m.worker.onerror = e => { e.preventDefault(); giveUp(`a load worker failed: ${e.message}`); };
      return m;
    });
  } catch (e) {
    console.warn(`no load workers: ${String(e)}`);
    pool = null;
  }
  return pool;
}

/** The pool given up: its workers ended, every job out failed. */
function giveUp(why: string): void {
  console.warn(why);
  for (const m of pool ?? []) m.worker.terminate();
  pool = null;
  for (const w of waiting.values()) w.fail(new Error(why));
  waiting.clear();
}

/** Job `name` run in a worker of the pool on `ask`, `transfer` (buffers of `ask` the page no longer needs) moved
 * over; rejects where there is no pool or the job failed (the caller then runs it itself). */
export function offThread<K extends JobName>(name: K, ask: JobAsk<K>, transfer: ArrayBuffer[] = []): Promise<JobValue<K>> {
  const members = poolOf();
  if (!members) return Promise.reject(new Error('no load workers on this page'));
  const member = members.reduce((a, b) => (b.out < a.out ? b : a));
  const id = next++;
  return new Promise<JobValue<K>>((done, fail) => {
    waiting.set(id, { done: done as (v: unknown) => void, fail });
    member.out++;
    member.worker.postMessage({ id, name, ask }, transfer);
  });
}
