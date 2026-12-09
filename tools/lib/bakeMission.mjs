/**
 * A mission baked into the look's one-file page (tools/lookGame.mjs `--mission`): the owner's try-out link opens
 * straight into it, no `?mission=` to add to the address. A small script first in the page's head puts the mission in
 * the address before the game reads it (src/game/pageFlags.ts), unless the address already names one; a file's address
 * may change its query (the HTML standard's "can have its URL rewritten": only its path may not), so it works opened
 * from disk too.
 *
 * @module
 */

/** `html` that opens into mission `id` when its address names none. */
export function bakeMission(html, id) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`look game: "${id}" is not a mission id`);
  const start = `<script>(() => { const u = new URL(location.href); if (!u.searchParams.has('mission')) { u.searchParams.set('mission', ${JSON.stringify(id)}); history.replaceState(history.state, '', u); } })();</script>`;
  const at = html.indexOf('<head>');
  if (at < 0) throw new Error('look game: the page has no <head> to bake the mission into');
  return html.slice(0, at + 6) + start + html.slice(at + 6);
}
