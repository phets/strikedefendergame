#!/bin/bash
# chain.sh <pr> [<pr>...]: integ -> ready -> land -> publish for the given PRs, holding one lock so two runs never
# share the clone at once (two overlapping runs on 2026-11-28 mixed one PR's build into another's check).
. "$(dirname "$0")/common.sh"
# The lock lives outside /tmp: Git Bash mounts /tmp per process ("usertemp"), and on 2026-11-28 a /tmp lock let two runs in at once.
L="$HOME/.sdg-ol2.lock"
until mkdir "$L" 2>/dev/null; do sleep 15; done
echo $$ > "$L/pid"
trap 'rm -rf "$L"' EXIT
N=$(echo "$@" | tr ' ' '-'); OUT="$W/integ-$N.out"
bash "$T/integ.sh" "$@" > "$OUT" 2>&1
grep -E "^(main|pr|unmerged|repacked)|smoke:owner (ok|FAILED)|check exit" "$OUT" | cut -c1-220
grep -q "check exit 0" "$OUT" || { echo "NOT LANDED: check failed (see $OUT)"; exit 1; }
# Every PR must be mergeable on GitHub itself before any lands (2026-11-29: a batch landed 5 of 7, then hit a conflict).
for p in "$@"; do m=$(gh pr view "$p" -R phets/strikedefendergame --json mergeable,baseRefName -q '"\(.baseRefName) \(.mergeable)"'); [ "$m" = "main MERGEABLE" ] || { echo "NOT LANDED: pr $p is '$m' on GitHub"; exit 1; }; done
for p in "$@"; do gh pr ready "$p" -R phets/strikedefendergame >/dev/null 2>&1; done
bash "$T/land.sh" "$OUT" && bash "$T/publish.sh"
