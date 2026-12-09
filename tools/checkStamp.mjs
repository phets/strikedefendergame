/**
 * The check's stamp (in the strike video game's repo tools): `npm run check` ends by writing the tree it passed on, and
 * the pre-push hook skips running the check again when the commit being pushed has exactly that tree.
 *
 * Why: `git push` opens its connection to GitHub, then runs the pre-push hook while holding it. The full check takes
 * about six minutes, and GitHub hangs up before the upload starts ("curl 52 Empty reply from server"; Wave 1,
 * 2026-12-06). Running the check first, then pushing, keeps every push checked without holding the connection open.
 *
 * The stamp is written only when the working tree is clean (no changed or untracked files), so the tree that passed is
 * the commit's own tree. It lives in the worktree's own git folder, never in the repo.
 *
 * Usage: `node tools/checkStamp.mjs write` (the end of `npm run check`); `node tools/checkStamp.mjs fresh <sha>...` (the
 * hook: exit 0 when every pushed commit's tree is the tree that passed, else 1).
 *
 * The light kind (`write light`, the end of `npm run check:light`; `fresh --light`, which also takes a full stamp) is
 * the pushes' own: every push runs the light check (the owner, 2026-11-18: light on pushes, full only at merge; the
 * hook's default since 2026-12-09). The full check runs on every PR at landing, and in the hook with SDG_PUSH_CHECK=full.
 *
 * @module
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

/** Where this worktree keeps its stamp of kind `kind` ('' for the full check's, 'light' for the light check's). */
const stampPath = (kind = '') => git('rev-parse', '--git-path', kind ? `check-stamp-${kind}` : 'check-stamp');

/** Whether the working tree has no changed, staged or untracked files (ignored ones, like `packed/`, aside). */
const isClean = () => git('status', '--porcelain') === '';

/** HEAD's tree. */
const headTree = () => git('rev-parse', 'HEAD^{tree}');

const command = process.argv[2];
if (command === 'write') {
  if (isClean()) writeFileSync(stampPath(process.argv[3] === 'light' ? 'light' : ''), `${headTree()}\n`);
  else console.log('checkStamp: the working tree has changes; no stamp written (the next push runs the check).');
} else if (command === 'fresh') {
  const isLight = process.argv[3] === '--light', shas = process.argv.slice(isLight ? 4 : 3);
  const passedTree = (kind) => { const path = stampPath(kind); return existsSync(path) ? readFileSync(path, 'utf8').trim() : ''; };
  const trees = [passedTree(''), ...(isLight ? [passedTree('light')] : [])].filter((t) => t !== '');
  const isFresh = trees.length > 0 && shas.length > 0 && shas.every((sha) => trees.includes(git('rev-parse', `${sha}^{tree}`)));
  process.exit(isFresh ? 0 : 1);
} else {
  console.error('usage: node tools/checkStamp.mjs write [light] | fresh [--light] <sha>...');
  process.exit(2);
}
