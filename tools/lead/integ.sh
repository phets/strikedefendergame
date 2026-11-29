#!/bin/bash
# integ.sh <pr> [<pr>...]: combine the PRs' current heads with origin/main in the lead's clone and run the full check.
. "$(dirname "$0")/common.sh"
cd "$B" && git fetch -q origin && git merge --abort 2>/dev/null; git reset -q --hard && git checkout -q --detach origin/main
echo "main $(git rev-parse HEAD)"
for n in "$@"; do H=$(gh pr view $n -R phets/strikedefendergame --json headRefOid -q .headRefOid); [ -n "$H" ] || { echo "pr $n: no head from GitHub (network?)"; echo "check exit 99"; exit 1; }; echo "pr $n $H"; git merge --no-edit -q $H 2>&1 | tail -2; echo "unmerged=[$(git diff --name-only --diff-filter=U | tr '\n' ' ')]"; done
npm ci --silent 2>&1 | tail -2
# packed/ is not in git: a PR that changes assets/ or the packer needs a repack, or the build ships the old models (2026-11-28, #266/#263).
if git diff --name-only origin/main HEAD | grep -qE '^(assets/|tools/bake/pack)'; then
  KTX_BIN='C:\Users\fabio\tools\KTX-Software\bin' PATH="/c/Users/fabio/tools/KTX-Software/bin:$PATH:/c/Windows/System32" /usr/bin/timeout 1800 npm run pack:assets > "$W/lastpack.log" 2>&1; echo "repacked exit $? ($(tail -1 "$W/lastpack.log"))"
fi
npm run check > "$W/lastcheck.log" 2>&1; rc=$?
grep -a -E "Tests|smoke:|error|FAIL|AssertionError|> npm run" "$W/lastcheck.log" | tail -14; echo "check exit $rc"
echo "tree $(git rev-parse HEAD^{tree})"
