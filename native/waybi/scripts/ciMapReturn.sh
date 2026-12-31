#!/usr/bin/env bash
# Times going back to the Map tab on a phone that keeps 20,000 spots (Nova, Dec 31: his kept 20,070 after long drives,
# and every return to the map was slow). Run by ciFlows.sh after map-return.yaml, which leaves the phone with a fresh
# install, signed in and the made-up data loaded: a screens flow can't keep spots itself, since lib/start.yaml clears
# Waybi's data. So: fill the phone's own spots, start Waybi again without clearing it (as ciOpenTime.sh does), time the
# taps (.maestro/timing/map-return-seeded.yaml) the 0.1.8 way and the new way, check the spots were still there, then take
# them off. Every [MapTiming] line goes into the job's log: fresh, seeded all (0.1.8's way), seeded paged (the new way).
# Run from native/waybi. RUNOUT is where the timed flow's files go.
set -uo pipefail
out=${RUNOUT:-.qa/ci/map-return}; mkdir -p "$out"
rc=0
python3 scripts/seedPhonePoints.py || exit 1
python3 scripts/seedPhonePoints.py --at-least 19000 || { echo "::error::map return: the phone didn't keep the made-up spots"; exit 1; }
# The fresh phone's times, from map-return.yaml just before this.
adb logcat -d 2>/dev/null | grep -oE '\[MapTiming\] (open|return) .*' | tail -n 4 | sed 's/^\[MapTiming\]/[MapTiming] fresh:/'
# Each way in its own fresh start, so each first open is a real first open: 0.1.8's way, then the new one.
# Each way is "<how place ideas read spots>-<hidden tabs>": 0.1.8's, #2078's, and the kept tabs.
pid_of() { adb shell pidof dev.moondreams.waybi 2>/dev/null | tr -d '\r' | awk '{print $1}'; }
for way in all-detach paged-detach paged-keep; do
  adb shell am force-stop dev.moondreams.waybi; sleep 2; adb logcat -c
  adb shell "am start -a android.intent.action.VIEW -d 'exp+waybi://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081'" >/dev/null 2>&1
  timeout -k 20 600 maestro test -e PLACES="${way%-*}" -e TABS="${way#*-}" .maestro/timing/map-return-seeded.yaml --test-output-dir "$out/seeded-$way" \
    > "$out/seeded-$way.log" 2>&1 || { rc=1; echo "::error::map return: the timed taps with 20,000 spots ($way) failed"; tail -n 40 "$out/seeded-$way.log"; }
  adb logcat -d 2>/dev/null | grep -oE '\[MapTiming\] (open|return) .*' | sed "s/^\[MapTiming\]/[MapTiming] seeded $way:/"
  # What it costs to keep: memory after the taps, and the CPU it uses in 30 s on the Sharing tab, with the map hidden behind it.
  pid=$(pid_of)
  if [ -n "$pid" ]; then
    echo "[MapCost] $way: memory $(adb shell dumpsys meminfo "$pid" 2>/dev/null | awk '/TOTAL PSS:|^ *TOTAL /{print $2; exit}') kB"
    t0=$(adb shell cat /proc/"$pid"/stat 2>/dev/null | awk '{print $14+$15}')
    sleep 30
    t1=$(adb shell cat /proc/"$pid"/stat 2>/dev/null | awk '{print $14+$15}')
    echo "[MapCost] $way: CPU $(( ${t1:-0} - ${t0:-0} )) ticks in 30 s with the map hidden"
  fi
done
# The made-up spots must still be there after the taps, or the times above came from an empty phone.
python3 scripts/seedPhonePoints.py --at-least 19000 || { echo "::error::map return: the spots were gone by the end of the taps"; rc=1; }
python3 scripts/seedPhonePoints.py --clear || rc=1
exit "$rc"
