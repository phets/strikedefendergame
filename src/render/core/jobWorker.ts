/**
 * A worker of the load's pool (in the strike video game; workerPool.ts): runs the job it is sent (jobs.ts) and hands
 * back its value, its buffers transferred, or the error's text.
 *
 * @module
 */
import { JOBS, type JobName } from './jobs';

/** A job sent to the worker: its number, its name and what it is asked. */
interface Sent { id: number; name: JobName; ask: never }

onmessage = async (e: MessageEvent<Sent>) => {
  const { id, name, ask } = e.data;
  try {
    const { value, transfer } = await JOBS[name](ask);
    (self as unknown as Worker).postMessage({ id, value }, transfer);
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};
