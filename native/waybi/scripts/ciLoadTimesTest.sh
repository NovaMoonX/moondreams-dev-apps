#!/usr/bin/env bash
# Checks scripts/ciLoadTimes.py with load lines shaped like #2078's runs of Dec 31 (tap on the Map tab to the map fully
# drawn, ms): the tabs check fails 0.1.8's way of going back to the Map tab with 20,000 kept spots and passes #2078's,
# against a fresh phone in the same run; a slow emulator alone doesn't fail it; a tab never measured does.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
fails=0
fail() { echo "FAIL: $1"; fails=$((fails + 1)); }
cat > "$work/limits.json" <<JSON
{ "limitMs": { "first": 16000, "return": 6000 }, "addedMs": { "return": 750 }, "addedFails": ${ADDED_FAILS:-true},
  "slowerThanRelease": { "factor": 1.5, "addedMs": 300 },
  "expect": ["map return", "places first", "places return", "sharing first", "sharing return"],
  "release": { "version": "0.1.8", "loads": { "places return": 200 } } }
JSON
# Lines for one pass: map returns (ms), then the other tabs' first open and returns.
pass() { # map returns..., then OTHERS= places/sharing return ms
  local ms
  echo "[MapTiming] open 7000ms renders=9"
  for ms in "$@"; do echo "[MapTiming] return ${ms}ms renders=1 focus=40ms"; done
  printf '[load] places first 700 ms\n[load] places return %s ms\n[load] places return %s ms\n[load] sharing first 650 ms\n[load] sharing return %s ms\n[load] sharing return %s ms\n' \
    "${OTHERS:-180}" "${OTHERS:-200}" "${OTHERS:-150}" "${OTHERS:-170}"
}
case_() { # name, used lines, fresh lines, expected status, expected text ("" for none)
  local name=$1 want=$4 text=$5 out st
  printf '%s\n' "$2" > "$work/used"; printf '%s\n' "$3" > "$work/fresh"
  out="$(python3 -I "$here/ciLoadTimes.py" check "$work/used" "$work/fresh" "$work/limits.json" "$work/out.json" 2>&1)"; st=$?
  [ "$st" -eq "$want" ] || fail "$name: status $st, expected $want. $(grep '::' <<< "$out" | head -n 2)"
  [ -z "$text" ] || grep -qF -- "$text" <<< "$out" || fail "$name: no \"$text\" in: $(grep -E '::|map' <<< "$out" | head -n 3)"
}
# #2078's final run (af5281c55), regular phone, each pass led by the ~0.3 s return straight after the open.
fresh="$(pass 310 4308 3191 3484)"
case_ "0.1.8's way with 20,000 spots (af5281c55): 5.0 s against 3.5 s fresh" "$(pass 300 5603 4975 5025)" "$fresh" 1 "map, going back: 1541 ms slower with a used phone's data"
case_ "#2078's way with 20,000 spots (af5281c55): 3.9 s, +460 ms" "$(pass 290 3295 4993 3944)" "$fresh" 0 ""
case_ "0.1.8's way in the first run (17683cf03): +1054 ms" "$(pass 320 3799 5299 3939)" "$(pass 300 2885 2602 2926)" 1 "1054 ms slower"
case_ "a slow emulator, the same both ways: passes" "$(pass 5200 5300 5500 5600 5800)" "$(pass 5000 5100 5300 5400 5700)" 0 ""
case_ "over the loose limit even as fresh" "$(pass 6400 6500 6600 6700 6800)" "$(pass 6300 6400 6500 6600 6700)" 1 "over the 6000 ms limit"
case_ "a tab never measured" "$(pass 3000 3100 3200 | grep -v sharing)" "$fresh" 1 "No load time for sharing first (used phone)"
case_ "much slower than the last release, under the limits: a warning" "$(OTHERS=900 pass 3000 3100 3200)" "$(OTHERS=880 pass 3000 3100 3200)" 0 "::warning::Much slower than the last release: places, going back: 900 ms, against 200 ms on 0.1.8"
case_ "no load lines at all" "" "" 1 "logged no screen load times"
# For 0.1.9 (addedFails false): the same 0.1.8 run only warns, and still fails on the ceiling.
sed -i 's/"addedFails": true/"addedFails": false/' "$work/limits.json"
case_ "warn only: 0.1.8's way names the difference without failing" "$(pass 300 5603 4975 5025)" "$fresh" 0 "::warning::Slower with a used phone's data: map, going back: 1541 ms"
case_ "warn only: still fails over the ceiling" "$(pass 6400 6500 6600 6700 6800)" "$(pass 6300 6400 6500 6600 6700)" 1 "over the 6000 ms limit"
sed -i 's/"addedFails": false/"addedFails": true/' "$work/limits.json"
# The map's own line stands for the map over the second-frame one; the run's middles are written for the release.
printf '[load] map return 90 ms\n%s\n' "$(pass 3000 3100 3200)" > "$work/used"
python3 -I "$here/ciLoadTimes.py" check "$work/used" "$work/used" "$work/limits.json" "$work/out.json" > /dev/null
grep -q '"map return": 3100' "$work/out.json" || fail "the map's own line doesn't stand for the map, or the middles aren't written: $(cat "$work/out.json")"
out="$(printf '[load] account first 900 ms\n[load] account return 400 ms\n' | python3 -I "$here/ciLoadTimes.py" table /dev/stdin)"
grep -q "| account | first | 1 | 900 ms |" <<< "$out" || fail "the screens table: $out"
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: the tabs check fails 0.1.8's Map return with 20,000 spots and passes #2078's, against a fresh phone in the same run (12 cases)"
