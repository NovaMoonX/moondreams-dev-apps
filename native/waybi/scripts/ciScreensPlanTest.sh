#!/usr/bin/env bash
# Cases for scripts/ciScreensPlan.py, run by mobile-qa.yml's changes job before it shares the screens runs: with 3, 24
# and every changed flow, and a release (every flow in light), each run lands on exactly one runner, none is missing,
# each runner starts with home, there are never more than six runners, and --verify catches a missing or doubled run.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
plan="$here/ciScreensPlan.py"
fails=0
mapfile -t flows < <(cd "$here/../.maestro/screens" && ls *.yaml | grep -v after-theme | sed 's/\.yaml$//' | grep -v '^home$')
changed_of() { local n=$1 out="" f; for f in "${flows[@]:0:$n}"; do out+=" native/waybi/.maestro/screens/$f.yaml"; done; echo "$out"; }
check() { # name, then env assignments
  local name=$1; shift
  local count dir part all expect
  count="$(env "$@" python3 "$plan" --count 2> /dev/null)"
  [ "$count" -ge 1 ] && [ "$count" -le 6 ] || { echo "FAIL $name: $count runners"; fails=$((fails + 1)); return; }
  dir="$(mktemp -d)"
  for part in screens screens-2 screens-3 screens-4 screens-5 screens-6; do
    env "$@" python3 "$plan" --part "$part" > "$dir/$part.txt"
    grep -q . "$dir/$part.txt" || { rm -f "$dir/$part.txt"; continue; }
    head -n 1 "$dir/$part.txt" | grep -qx 'light|home' || { echo "FAIL $name: $part doesn't start with home"; fails=$((fails + 1)); }
    cp "$dir/$part.txt" "$dir/ran-$part.txt"
  done
  all="$(cat "$dir"/screens*.txt | grep -v '|home$' | sort)"
  [ -z "$(printf '%s\n' "$all" | uniq -d)" ] || { echo "FAIL $name: a run on two runners"; fails=$((fails + 1)); }
  expect="$(env "$@" python3 "$plan" --part all | grep -v '|home$' | sort)"
  [ "$all" = "$expect" ] || { echo "FAIL $name: the runners' runs aren't every run once"; fails=$((fails + 1)); }
  env "$@" python3 "$plan" --verify "$dir" > /dev/null || { echo "FAIL $name: --verify refused a full set"; fails=$((fails + 1)); }
  if [ -n "$expect" ]; then
    sed -i '$d' "$dir/ran-screens.txt"
    ! env "$@" python3 "$plan" --verify "$dir" > /dev/null || { echo "FAIL $name: --verify missed a missing run"; fails=$((fails + 1)); }
    cp "$dir/screens.txt" "$dir/ran-screens.txt"; tail -n 1 "$dir/screens.txt" >> "$dir/ran-screens.txt"
    ! env "$@" python3 "$plan" --verify "$dir" > /dev/null || { echo "FAIL $name: --verify missed a doubled run"; fails=$((fails + 1)); }
  fi
  echo "ok: $name, $count runners, $(printf '%s\n' "$expect" | grep -c .) runs besides home"
  rm -rf "$dir"
}
check "3 changed flows" SCREENS_CHANGED="$(changed_of 3)"
check "24 changed flows" SCREENS_CHANGED="$(changed_of 24)"
# Every flow changed at once can't fit six runners in the job's limit: the changes job stops at once and says so.
SCREENS_CHANGED="$(changed_of ${#flows[@]})" python3 "$plan" --count > /dev/null 2>&1
[ $? -eq 3 ] || { echo "FAIL: every flow changed should stop with too many runs"; fails=$((fails + 1)); }
check "a release (every flow in light, 3 changed)" ALL_SCREENS=true SCREENS_CHANGED="$(changed_of 3)"
check "dark too" DARK_SCREENS=true SCREENS_CHANGED="$(changed_of 5)"
[ "$(SCREENS_CHANGED= python3 "$plan" --count)" = 0 ] || { echo "FAIL: no changed flow still asks for runners"; fails=$((fails + 1)); }
[ "$fails" -eq 0 ] && echo "ciScreensPlan: all cases pass." || { echo "ciScreensPlan: $fails failed."; exit 1; }
