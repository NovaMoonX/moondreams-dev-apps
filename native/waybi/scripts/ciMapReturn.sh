#!/usr/bin/env bash
# Times going back to the Map tab on a phone that keeps 20,000 spots (Nova, Dec 31: his kept 20,070 after long drives,
# and every return to the map was slow). Run by ciFlows.sh after map-return.yaml, which leaves the phone with a fresh
# install, signed in and the made-up data loaded: a screens flow can't keep spots itself, since lib/start.yaml clears
# Waybi's data. So: fill the phone's own spots, start Waybi again without clearing it (as ciOpenTime.sh does), time the
# taps (.maestro/timing/map-return-seeded.yaml), check the spots were still there, then take them off.
# Run from native/waybi. RUNOUT is where the timed flow's files go.
set -uo pipefail
out=${RUNOUT:-.qa/ci/map-return}; mkdir -p "$out/seeded"
rc=0
python3 scripts/seedPhonePoints.py || exit 1
python3 scripts/seedPhonePoints.py --at-least 19000 || { echo "::error::map return: the phone didn't keep the made-up spots"; exit 1; }
adb shell "am start -a android.intent.action.VIEW -d 'exp+waybi://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081'" >/dev/null 2>&1
timeout -k 20 600 maestro test .maestro/timing/map-return-seeded.yaml --test-output-dir "$out/seeded" > "$out/seeded/maestro.log" 2>&1 || rc=1
grep -E '\[MapTiming\]' "$out/seeded/maestro.log" | sed 's/^.*\(\[MapTiming\]\)/\1 seeded:/' || true
[ "$rc" -eq 0 ] || { echo "::error::map return: the timed taps with 20,000 spots failed"; tail -n 40 "$out/seeded/maestro.log"; }
# The made-up spots must still be there after the taps, or the times above came from an empty phone.
python3 scripts/seedPhonePoints.py --at-least 19000 || { echo "::error::map return: the spots were gone by the end of the taps"; rc=1; }
python3 scripts/seedPhonePoints.py --clear || rc=1
exit "$rc"
