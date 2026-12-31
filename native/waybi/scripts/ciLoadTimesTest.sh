#!/usr/bin/env bash
# Checks scripts/ciLoadTimes.py with made-up "[load]" lines: the tabs check fails when a tab is slow to show (going
# back to the Map tab, as on 0.1.8, Dec 31) or wasn't measured, and only warns when a tab is much slower than the last
# release yet under its limit.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
fails=0
fail() { echo "FAIL: $1"; fails=$((fails + 1)); }
cat > "$work/limits.json" <<'JSON'
{ "limitMs": { "first": 2500, "return": 1200 }, "slowerThanRelease": { "factor": 1.5, "addedMs": 300 },
  "expect": ["map return", "places first", "places return", "sharing first", "sharing return"],
  "release": { "version": "0.1.8", "loads": { "places return": 200 } } }
JSON
quick=$'[load] places first 700 ms\n[load] map return 300 ms\n[load] sharing first 650 ms\n[load] map return 280 ms\n[load] places return 180 ms\n[load] map return 310 ms\n[load] sharing return 150 ms'
case_() { # name, log lines, expected status, expected text ("" for none)
  local name=$1 lines=$2 want=$3 text=$4 out st
  printf '%s\n' "$lines" > "$work/log"
  out="$(python3 -I "$here/ciLoadTimes.py" check "$work/log" "$work/limits.json" "$work/out.json" 2>&1)"; st=$?
  [ "$st" -eq "$want" ] || fail "$name: status $st, expected $want. $(head -n 3 <<< "$out")"
  [ -z "$text" ] || grep -qF -- "$text" <<< "$out" || fail "$name: no \"$text\" in: $(tail -n 3 <<< "$out")"
}
case_ "going back to the Map tab is slow (0.1.8, Dec 31)" "$(sed -E 's/map return [0-9]+ ms/map return 2400 ms/' <<< "$quick")" 1 "Too slow to show: map, going back"
case_ "every tab quick" "$quick" 0 ""
case_ "one slow return among quick ones is the most, not the middle" "${quick//map return 280 ms/map return 2400 ms}" 0 "2400 ms"
case_ "a tab never measured" "$(grep -v sharing <<< "$quick")" 1 "No load time for sharing first"
case_ "much slower than the last release, under the limit: a warning" "${quick//places return 180 ms/places return 900 ms}" 0 "::warning::Much slower than the last release: places, going back: 900 ms, against 200 ms on 0.1.8"
case_ "no load lines at all" "" 1 "logged no screen load times"
grep -q '"map return": 300' "$work/out.json" 2>/dev/null || { printf '%s\n' "$quick" > "$work/log"; python3 -I "$here/ciLoadTimes.py" check "$work/log" "$work/limits.json" "$work/out.json" >/dev/null; grep -q '"map return": 300' "$work/out.json" || fail "the run's middles aren't written for the release"; }
out="$(printf '[load] account first 900 ms\n[load] account return 400 ms\n' | python3 -I "$here/ciLoadTimes.py" table /dev/stdin)"
grep -q "| account | first | 1 | 900 ms |" <<< "$out" || fail "the screens table: $out"
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: the tabs check fails on a slow or unmeasured tab, warns on one much slower than the last release (8 cases)"
