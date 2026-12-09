/**
 * The game's start-up phase (a video game): from the page's start until the game is warm and ready to be played, the
 * table held in its splash state (src/ui/table/splash.ts) under the page's splash picture.
 *
 * A stand-in with PR A's names and signatures (the start-up's warm-up, which replaces this file): there, the table's
 * screen begins the phase and ends it once warm. Until it lands nobody calls `beginStartup`, so the phase begins at
 * the first question asked of it and ends once the table's screen is drawn (`window.__table.ready`, tableHook.ts).
 *
 * @module
 */

/** Where the phase is: not begun, starting, or the game ready. */
let phase: 'idle' | 'starting' | 'ready' = 'idle';
/** Those waiting for the game to be ready. */
const waiting: (() => void)[] = [];

/** The table's screen drawn (the stand-in's end of the phase). */
const isTableReady = () => typeof window !== 'undefined' && !!(window as unknown as { __table?: { ready?: boolean } }).__table?.ready;

/** Begins the start-up phase (no-op once begun). */
export function beginStartup(): void {
  if (phase !== 'idle') return;
  phase = 'starting';
  // (The stand-in's end: polled each frame until the table's screen is drawn.)
  const look = () => { if (phase !== 'starting') return; if (isTableReady()) gameReady(); else if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(look); };
  look();
}

/** Whether the game is still starting up (the phase begun, the game not yet ready). */
export function isStarting(): boolean {
  beginStartup();
  return phase === 'starting';
}

/** Ends the phase: the game ready, everyone waiting told. */
export function gameReady(): void {
  phase = 'ready';
  waiting.splice(0).forEach(done => done());
}

/** Resolves once the game is ready to be played. */
export function whenGameReady(): Promise<void> {
  beginStartup();
  return phase === 'ready' ? Promise.resolve() : new Promise(done => { waiting.push(done); });
}
