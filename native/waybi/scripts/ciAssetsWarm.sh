#!/usr/bin/env bash
# Has the test server (Metro on the runner) ready every font Waybi loads before the first flow: each is fetched once
# from the runner, with a retry. On #2019's run (Dec 28) a phone asked Metro for Fredoka while it was busy, the download
# failed, and the dev-only error box sat over the welcome screen, so the flow failed before its first step.
# The fonts are the ones src/app/_layout.tsx imports (@expo-google-fonts/<family>/<weight>). Never fails the job: a font
# that still won't come is a warning, and ciFlows.sh starts a flow once more when it meets the same failure.
set -uo pipefail
cd "$(dirname "$0")/.."
METRO=${METRO:-http://127.0.0.1:8081}
mapfile -t fonts < <(grep -oE "@expo-google-fonts/[a-z-]+/[0-9A-Za-z]+'" src/app/_layout.tsx | tr -d "'" | sort -u)
ready=0
for mod in "${fonts[@]}"; do
  file=$(ls node_modules/"$mod"/*.ttf 2>/dev/null | head -n 1)
  [ -n "$file" ] || { echo "::warning::No font file for $mod in node_modules."; continue; }
  url="$METRO/assets/?unstable_path=.%2F$(printf '%s' "$file" | sed 's#/#%2F#g; s#@#%40#g')&platform=android"
  ok=""
  for wait in 0 5 15; do
    sleep "$wait"
    if curl -sf --max-time 60 -o /dev/null "$url"; then ok=1; break; fi
  done
  if [ -n "$ok" ]; then ready=$((ready + 1)); else echo "::warning::The test server couldn't serve $(basename "$file") after three tries."; fi
done
echo "Fonts ready on the test server: $ready of ${#fonts[@]}."
