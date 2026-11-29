// A CPU profile's longest busy stretch (a video game's battle start: tools/smokeOwner.mjs SMOKE_PROFILE_START): the
// longest run of samples with no idle between them, and within it the functions that took the most time, by themselves
// and with what they called (their whole stacks).
//
//   node tools/profileLongTask.mjs <profile.json> [top, 30]
import { readFileSync } from 'node:fs';

const profile = JSON.parse(readFileSync(process.argv[2], 'utf8')), top = Number(process.argv[3] ?? 30);
const nodes = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const nameOf = n => `${n.callFrame.functionName || '(anonymous)'} ${(n.callFrame.url || '').replace(/^.*\//, '')}:${n.callFrame.lineNumber + 1}`;
const isIdle = id => nodes.get(id).callFrame.functionName === '(idle)';
// The samples' times, µs.
let t = profile.startTime;
const at = profile.timeDeltas.map(d => (t += d));
// The longest busy stretch: consecutive samples, none idle.
let best = { from: 0, to: 0 }, from = -1;
profile.samples.forEach((id, k) => {
  if (isIdle(id)) { if (from >= 0 && at[k - 1] - at[from] > at[best.to] - at[best.from]) best = { from, to: k - 1 }; from = -1; }
  else if (from < 0) from = k;
});
const ms = (at[best.to] - at[best.from]) / 1000;
console.log(`longest busy stretch: ${ms.toFixed(1)} ms, ${((at[best.from] - profile.startTime) / 1000).toFixed(0)} ms into the profile`);
const self = new Map(), total = new Map();
for (let k = best.from; k <= best.to; k++) {
  const dt = (at[k + 1] ?? at[k]) - at[k];
  let id = profile.samples[k];
  self.set(nameOf(nodes.get(id)), (self.get(nameOf(nodes.get(id))) ?? 0) + dt);
  const seen = new Set();
  for (; id !== undefined; id = parent.get(id)) { const nm = nameOf(nodes.get(id)); if (!seen.has(nm)) { seen.add(nm); total.set(nm, (total.get(nm) ?? 0) + dt); } }
}
const list = (m, title) => { console.log(`\n${title}`); [...m].sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([n, v]) => console.log(`${(v / 1000).toFixed(1).padStart(7)} ms  ${n}`)); };
list(self, 'by themselves:');
list(total, 'with what they called:');

// The frames: each run of samples under the same top-level call (the game loop's tick, `FRAME` in the address of its
// function, or the first call under the root), the longest of them broken down as above.
const rootChild = k => { let id = profile.samples[k], last = null; for (; parent.has(id); id = parent.get(id)) last = id; return last; };
const runs = [];
let cur = null;
profile.samples.forEach((id, k) => {
  const c = isIdle(id) ? null : rootChild(k), nm = c ? nameOf(nodes.get(c)) : null;
  if (nm && cur && cur.name === nm) cur.to = k;
  else { if (cur) runs.push(cur); cur = nm ? { name: nm, from: k, to: k } : null; }
});
if (cur) runs.push(cur);
const longest = runs.map(r => ({ ...r, ms: (at[r.to] - at[r.from]) / 1000 })).sort((a, b) => b.ms - a.ms).slice(0, 5);
console.log('\nthe longest top-level calls:');
for (const r of longest) console.log(`${r.ms.toFixed(1).padStart(7)} ms  ${r.name}, ${((at[r.from] - profile.startTime) / 1000).toFixed(0)} ms in`);
const L = longest.find(r => !process.env.FRAME || r.name.startsWith(process.env.FRAME + ' ')) ?? longest[0];
const self2 = new Map(), total2 = new Map();
for (let k = L.from; k <= L.to; k++) {
  const dt = (at[k + 1] ?? at[k]) - at[k];
  let id = profile.samples[k];
  self2.set(nameOf(nodes.get(id)), (self2.get(nameOf(nodes.get(id))) ?? 0) + dt);
  const seen = new Set();
  for (; id !== undefined; id = parent.get(id)) { const nm = nameOf(nodes.get(id)); if (!seen.has(nm)) { seen.add(nm); total2.set(nm, (total2.get(nm) ?? 0) + dt); } }
}
list(self2, `the longest call (${L.ms.toFixed(1)} ms), by themselves:`);
list(total2, 'with what they called:');
