#!/bin/bash
# In the strike video game: every finished SINNON model of the village study into models/ (LOD1), once each
cd "$(dirname "$0")"
curl -s -H 'X-Agent: strike-3d-models' "http://127.0.0.1:47110/api/v1/projects/strike-village-aaa/assets" > assets.json
python - > ok.txt <<'EOF'
import json
d = json.load(open("assets.json"))
for x in d.get("assets", d):
    n = x["name"]
    if x.get("latest_status") == "succeeded" and x.get("kind") != "texture" and not n.startswith("tex_") and n not in ("firewood_stack", "wire_fence"):
        print(n, x["id"])
EOF
tr -d '\r' < ok.txt | while read n id; do
  [ -s "models/$n.glb" ] && continue
  curl -s -H 'X-Agent: strike-3d-models' -o "models/$n.glb" "http://127.0.0.1:47110/api/v1/assets/$id/versions/1/files/model_LOD1.glb" && echo "got $n"
done
