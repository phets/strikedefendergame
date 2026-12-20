/**
 * The ops room's live dev server (in the strike video game; `?room=ops&live=1`, docs/roles/rendering.md "The ops room
 * live"): Vite's dev server on a fixed port with hot updates, started detached (no window, it outlives the shell that
 * started it), its PID in live-server.pid and its output in live-server.log at the checkout's root.
 *
 *   node tools/roomLive.mjs start [port]   (default 5199; the page: http://localhost:<port>/look/game.html?opening=off&room=ops&live=1)
 *   node tools/roomLive.mjs stop
 *   node tools/roomLive.mjs status
 *
 * @module
 */
import { spawn, execSync } from 'node:child_process';
import { existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..'), PID = resolve(ROOT, 'live-server.pid'), LOG = resolve(ROOT, 'live-server.log');
const [cmd = 'status', portArg] = process.argv.slice(2), port = Number(portArg ?? 5199);
const pageOf = p => `http://localhost:${p}/look/game.html?opening=off&room=ops&live=1`;

/** Whether process `pid` runs. */
function isRunning(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
/** The PID written, or null. */
const pidNow = () => (existsSync(PID) ? Number(readFileSync(PID, 'utf8').trim()) || null : null);

if (cmd === 'start') {
  const was = pidNow();
  if (was && isRunning(was)) { console.log(`already running (PID ${was}): ${pageOf(port)}`); process.exit(0); }
  const out = openSync(LOG, 'a');
  const child = spawn(process.execPath, [resolve(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort', '--host', 'localhost'],
    { cwd: ROOT, detached: true, windowsHide: true, stdio: ['ignore', out, out] });
  writeFileSync(PID, String(child.pid));
  child.unref();
  console.log(`started (PID ${child.pid}, log ${LOG}): ${pageOf(port)}`);
} else if (cmd === 'stop') {
  const pid = pidNow();
  if (!pid || !isRunning(pid)) console.log('not running');
  else {
    // (The whole tree: Vite's esbuild service with it.)
    if (process.platform === 'win32') execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }); else process.kill(-pid);
    console.log(`stopped (PID ${pid})`);
  }
  rmSync(PID, { force: true });
} else {
  const pid = pidNow();
  console.log(pid && isRunning(pid) ? `running (PID ${pid}): ${pageOf(port)}` : 'not running');
}
