#!/bin/bash
# The lead's merge tools share one working folder outside the repo (docs/roles/lead.md): its clone of the repo
# ("ol2", where PRs are combined, checked and built), the check outputs, and the walk's frames.
# SDG_LEAD_DIR moves it; the default is in the user's home, never under /tmp (Git Bash mounts /tmp per process).
T="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
W="${SDG_LEAD_DIR:-$HOME/.sdg-lead}"
B="$W/ol2"
mkdir -p "$W"
[ -d "$B/.git" ] || git clone -q https://github.com/phets/strikedefendergame.git "$B"
