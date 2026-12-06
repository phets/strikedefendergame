/**
 * The sound's keys (a video game's audio, src/audio/audio.ts), heard first of every listener of src/ui/keymap.ts: any
 * key starts the sound (a browser plays nothing before a press); a card's number key latches as its press would, R
 * (the unit shelf's stores) as a tile; M mutes and unmutes, - and = step the volume by a tenth, each kept.
 *
 * @module
 */
import type { KeyListener } from '../ui/keymap';

/** What the sound's keys move: its start, a latch heard (`card` or `tile`; nothing before the sound has started), the
 * mute and volume kept, and their keeping (applied to the master and stored). */
interface AudioKeyParts {
  start(): void;
  latch(kind: 'card' | 'tile'): void;
  kept: { isMuted: boolean; volume: number };
  keep(): void;
}

/** The sound's keys over `a`. */
export function audioKeys(a: AudioKeyParts): KeyListener {
  return {
    down(e) {
      a.start();
      // A card's number key latches it as its press would.
      if (/^Digit[1-9]$/.test(e.code)) a.latch('card');
      // R opens and closes the unit shelf's stores (src/ui/shelf/shelf.ts), as its cap does: a tile's latch.
      if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) a.latch('tile');
      const kept = a.kept;
      if (e.code === 'KeyM') kept.isMuted = !kept.isMuted;
      else if (e.code === 'Minus') kept.volume = Math.max(0, Math.round((kept.volume - 0.1) * 10) / 10);
      else if (e.code === 'Equal') kept.volume = Math.min(1, Math.round((kept.volume + 0.1) * 10) / 10);
      else return;
      a.keep();
    },
  };
}
