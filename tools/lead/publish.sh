#!/bin/bash
# publish.sh: after every merge to main (the owner's rule, 2026-11-28: "main should always have a playable build to
# download"). Publishes the look file the combined check already built in the lead's clone (no rebuild, the owner's
# point): only if the clone's tree is main's tree. Adds the $5,000 copy, walks the file (table -> early Start ->
# battle, and a pan on Lübeck), and only if both walks pass uploads both files to the preview-patch release.
. "$(dirname "$0")/common.sh"
cd "$B" && git fetch -q origin
MAIN=$(git rev-parse origin/main^{tree}); HERE=$(git rev-parse HEAD^{tree})
[ "$MAIN" = "$HERE" ] || { echo "NOT PUBLISHED: the checked build ($HERE) is not main's tree ($MAIN)"; exit 1; }
[ -f dist/strikedefendergame-look.html ] || { echo "NOT PUBLISHED: no look file in the checked build"; exit 1; }
node tools/previewCash.mjs 2>&1 | tail -1
mkdir -p "$W/frames"
WALK=$(timeout 330 node "$T/walk.mjs" "$B/dist/strikedefendergame-look.html" "$W/frames/early" "$B/node_modules" 2>&1 | tail -1)
echo "walk: $WALK"
PAN=$(timeout 150 node "$T/pan.mjs" "$B/dist/strikedefendergame-look.html" "$W/frames/pub" "$B/node_modules" luebeck-1 2>&1 | tail -1)
echo "pan: $PAN"
case "$WALK" in *"navigations 0 | no errors"*) ;; *) echo "NOT PUBLISHED: the walk failed"; exit 1;; esac
case "$WALK" in *"not reached"*) echo "NOT PUBLISHED: no battle reached"; exit 1;; esac
case "$PAN" in *"no errors"*) ;; *) echo "NOT PUBLISHED: the Lübeck pan probe failed"; exit 1;; esac
gh release upload preview-patch dist/strikedefendergame-look.html dist/strikedefendergame-look-cash5000.html --clobber -R phets/strikedefendergame || { echo "NOT PUBLISHED: upload failed"; exit 1; }
echo "published main tree $HERE: $(gh release view preview-patch -R phets/strikedefendergame --json assets -q '.assets[] | select(.name|startswith("strikedefendergame-look")) | "\(.name) \(.size)"' | tr '\n' ' ')"
