#!/bin/bash
# land.sh <integ output file>: merge the PRs it lists, only if the check passed, nothing conflicted, and main and every
# head are unchanged; then compare trees.
. "$(dirname "$0")/common.sh"
O="$1"; cd "$B" && git fetch -q origin
grep -q "check exit 0" "$O" || { echo "NOT MERGED: check failed"; exit 1; }
grep -q "unmerged=\[[^]]" "$O" && { echo "NOT MERGED: conflicts"; exit 1; }
M=$(grep -o "^main [0-9a-f]\{40\}" "$O" | cut -d' ' -f2); [ "$(git rev-parse origin/main)" = "$M" ] || { echo "NOT MERGED: main moved"; exit 1; }
grep "^pr " "$O" | while read _ n h; do [ "$(gh pr view $n -R phets/strikedefendergame --json headRefOid -q .headRefOid)" = "$h" ] || { echo "NOT MERGED: pr $n head moved"; exit 1; }; done || exit 1
grep "^pr " "$O" | while read _ n h; do gh pr ready $n -R phets/strikedefendergame >/dev/null 2>&1; gh pr merge $n -R phets/strikedefendergame --merge --match-head-commit $h && echo "merged $n" || { echo "FAILED at $n"; exit 1; }; sleep 3; done || exit 1
git fetch -q origin; echo "main $(git rev-parse --short origin/main) tree $(git rev-parse origin/main^{tree}) checked $(grep -o '^tree [0-9a-f]*' "$O" | cut -d' ' -f2)"
