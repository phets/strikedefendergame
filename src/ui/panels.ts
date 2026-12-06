/**
 * The HUD's panel list (a video game's interface): every panel of the battle's HUD is one entry of a list
 * (src/game/battleHud.ts HUD_PANELS), mounted in the list's order by {@link mountPanels}, so a new panel is one entry
 * instead of hand-wiring. An entry mounts its panel from the battle's context and the panels mounted before it (the
 * order is the keys' order too: a panel that takes Escape in the capture phase is mounted before the ones it must
 * close first), hands on what the others and the page need (`value`), and may have a frame's update, a place in the
 * view's overlay and a disposal at the battle's end.
 *
 * @module
 */

/** One panel, mounted: what it hands the others and the page, its frame's update, how it is laid in the view's overlay
 * (`attach`, by its entry's `overlay` place) and what its disposal does at the battle's end. */
interface Mounted<V, F> {
  readonly value: V;
  update?(frame: F): void;
  attach?(): void;
  dispose?(): void;
}

/** One entry of a panel list: the panel `id` (its key in the panels mounted), its place in the view's overlay (back to
 * front, for a panel laid there), and its mounting from the context `ctx` and the panels mounted before it. */
interface PanelDef<C, P, K extends keyof P, F> {
  readonly id: K;
  readonly overlay?: number;
  mount(ctx: C, before: Partial<P>): Mounted<P[K], F> | Promise<Mounted<P[K], F>>;
}

/** A panel list: one entry for each of the panels `P`, in the order they are mounted. */
export type PanelList<C, P, F> = readonly { [K in keyof P]: PanelDef<C, P, K, F> }[keyof P][];

/** The panels of `list` mounted in its order with `ctx`, each disposed in that order when `signal` aborts, those with
 * a place laid in the view's overlay back to front; their values by id, and the frame's update of them all, in the
 * list's order. */
export async function mountPanels<C, P, F>(list: PanelList<C, P, F>, ctx: C, signal: AbortSignal): Promise<{ panels: P; update(frame: F): void }> {
  const panels: Partial<P> = {}, updates: ((frame: F) => void)[] = [], laid: { at: number; attach(): void }[] = [];
  for (const def of list) {
    const made = def.mount(ctx, panels), m = made instanceof Promise ? await made : made;
    panels[def.id] = m.value;
    if (m.update) updates.push(frame => m.update!(frame));
    if (m.dispose) signal.addEventListener('abort', () => m.dispose!());
    if (m.attach && def.overlay !== undefined) laid.push({ at: def.overlay, attach: () => m.attach!() });
  }
  for (const l of laid.sort((a, b) => a.at - b.at)) l.attach();
  return { panels: panels as P, update(frame: F): void { for (const u of updates) u(frame); } };
}
