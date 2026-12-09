/**
 * Runs the front-look shots from this worktree whatever the caller's folder (the heavy queue starts jobs from the
 * MERGE repo): `node <this> <out> [looks] [missions]`.
 *
 * @module
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const r = spawnSync(process.execPath, [join(here, 'frontLookShots.mjs'), ...process.argv.slice(2)], { cwd: join(here, '..'), stdio: 'inherit' });
process.exit(r.status ?? 1);
