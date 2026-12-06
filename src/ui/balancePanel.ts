/**
 * The balance table in the game (step D; docs/HOUSE-RULES.md 3): F2 shows every number of src/balance.json in one
 * table that fits the screen (nothing scrolls), each field changed in place and taking effect at once (the rules read
 * the table every step). The changes are kept in this browser (localStorage) until reset; COPY puts the whole table on
 * the clipboard as balance.json, to be committed. A tuning tool for the owner and the team, not part of the game's
 * own screen: its labels are the table's own names.
 *
 * @module
 */
import type { KeyListener } from './keymap';


/** Where this browser keeps the changed table. */
const KEY = 'strikedefendergame.balance';

/** A number's place in the table: its path of keys. */
type Path = (string | number)[];

/** Every number in `o`, with its path. */
function numbersOf(o: unknown, path: Path = []): { path: Path; value: number }[] {
  if (typeof o === 'number') return [{ path, value: o }];
  if (Array.isArray(o)) return o.flatMap((v, k) => numbersOf(v, [...path, k]));
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => numbersOf(v, [...path, k]));
  return [];
}

/** Sets the number at `path` in `o`. */
function setAt(o: Record<string, unknown>, path: Path, value: number): void {
  let at: Record<string | number, unknown> = o;
  for (const k of path.slice(0, -1)) at = at[k] as Record<string | number, unknown>;
  at[path[path.length - 1]!] = value;
}

/** Copies every number of `from` onto `to` where `to` has the same path (an old saved table never adds fields). */
function overlay(to: Record<string, unknown>, from: unknown): void {
  const known = new Set(numbersOf(to).map(n => n.path.join('.')));
  for (const n of numbersOf(from)) if (known.has(n.path.join('.'))) setAt(to, n.path, n.value);
}

/** The table changed in this browser, laid over `table` (in place), if any was kept. */
export function loadKept(table: Record<string, unknown>): void {
  try { const kept = localStorage.getItem(KEY); if (kept) overlay(table, JSON.parse(kept)); } catch { /* no storage: the table as shipped */ }
}

/** The balance table's key: F2 shows and hides it (`toggle`). */
export function balanceKeys(toggle: () => void): KeyListener {
  return { down: e => { if (e.code === 'F2') { e.preventDefault(); toggle(); } } };
}

/** The panel, toggled by F2, editing `table` in place; `shipped` is the table as the build has it (for RESET). */
export function balancePanel(table: Record<string, unknown>, shipped: unknown): void {
  const host = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'balance' }));
  host.hidden = true;
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(table)); } catch { /* not kept */ } };
  const draw = () => {
    // One block per top-level part (column, position, each asset), side by side.
    const parts = Object.entries(table).filter(([, v]) => typeof v === 'object');
    const blocks = parts.flatMap(([name, v]) => (Array.isArray(v) && v.every(x => x && typeof x === 'object') ? v.map((x, k) => ({ title: `${name} ${(x as { id?: string }).id ?? k}`, base: [name, k] as Path, o: x })) : [{ title: name, base: [name] as Path, o: v }]))
      .filter(b => numbersOf(b.o).length);
    host.innerHTML = `<div class="blocks">${blocks.map(b => `<div class="block"><b>${b.title}</b>${numbersOf(b.o).map(n => `<label>${n.path.join('.')}<input data-path="${[...b.base, ...n.path].join('.')}" value="${n.value}"></label>`).join('')}</div>`).join('')}</div><div class="actions"><button data-act="copy">COPY</button><button data-act="reset">RESET</button></div>`;
  };
  host.addEventListener('change', e => {
    const input = e.target as HTMLInputElement, value = Number(input.value);
    if (!input.dataset.path || !Number.isFinite(value)) return;
    setAt(table, input.dataset.path.split('.').map(k => (/^\d+$/.test(k) ? Number(k) : k)), value);
    keep();
  });
  host.addEventListener('click', e => {
    const act = (e.target as HTMLElement).dataset.act;
    if (act === 'copy') void navigator.clipboard?.writeText(`${JSON.stringify(table, null, 2)}\n`);
    if (act === 'reset') { overlay(table, shipped); try { localStorage.removeItem(KEY); } catch { /* none kept */ } draw(); }
  });
  // Keys typed into the table are its own, never the game's.
  host.addEventListener('keydown', e => e.stopPropagation());
  const keys = balanceKeys(() => { host.hidden = !host.hidden; if (!host.hidden) draw(); });
  window.addEventListener('keydown', e => keys.down!(e));
}
