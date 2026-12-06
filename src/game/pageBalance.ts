/**
 * The page's balance table (a video game; docs/HOUSE-RULES.md 3): one object for the page, which the F2 panel
 * (src/ui/balancePanel.ts) and the battle being played both hold, made fresh in place before each battle, so a
 * second battle on the page (the one-page plan of 2026-11-27) never inherits the first's mission.
 *
 * @module
 */
import balanceTable from '../balance.json';
import { loadBalance, type Balance } from '../rules/spec';
import { loadKept } from '../ui/balancePanel';

/** The shipped table, as it came with the game (the F2 panel's "shipped"). */
export const SHIPPED: unknown = balanceTable;

/** The page's table, checked as it is read (src/rules/spec.ts loadBalance: a typo in the table fails at load). */
export const BALANCE: Balance = loadBalance(structuredClone(balanceTable));

/** BALANCE as a battle starts from it, in place: the shipped table, the changes kept in this browser with F2 laid
 * over it, and the look's own figures where the page draws the look (`isLook`: src/balance.json look). A mission is
 * laid over it after (src/game/outerLoop.ts). */
export function freshBalance(isLook: boolean): Balance {
  const table = BALANCE as unknown as Record<string, unknown>;
  for (const k of Object.keys(table)) delete table[k];
  Object.assign(table, structuredClone(balanceTable));
  loadKept(table);
  if (isLook) Object.assign(BALANCE.column, BALANCE.look?.column ?? {});
  return BALANCE;
}
