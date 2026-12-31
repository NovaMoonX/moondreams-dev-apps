#!/usr/bin/env bash
# Cases for scripts/ciScreensPlan.py, run by mobile-qa.yml's changes job before it shares the screens runs: with 3, 24
# and every changed flow, and a release (every flow in light), each run lands on exactly one runner, none is missing,
# each runner starts with home, there are never more than MAX_RUNNERS runners, and --verify catches a missing or doubled run.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
plan="$here/ciScreensPlan.py"
fails=0
max="$(python3 -c "import sys; sys.path.insert(0, '$here'); import ciScreensPlan as p; print(p.MAX_RUNNERS)")"
mapfile -t flows < <(cd "$here/../.maestro/screens" && ls *.yaml | grep -v after-theme | sed 's/\.yaml$//' | grep -v '^home$')
changed_of() { local n=$1 out="" f; for f in "${flows[@]:0:$n}"; do out+=" native/waybi/.maestro/screens/$f.yaml"; done; echo "$out"; }
check() { # name, then env assignments
  local name=$1; shift
  local count dir part all expect
  count="$(env "$@" python3 "$plan" --count 2> /dev/null)"
  [ "$count" -ge 1 ] && [ "$count" -le "$max" ] || { echo "FAIL $name: $count runners"; fails=$((fails + 1)); return; }
  dir="$(mktemp -d)"
  for part in screens screens-2 screens-3 screens-4 screens-5 screens-6 screens-7 screens-8 screens-9 screens-10 screens-11; do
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
# Every flow changed at once can't fit MAX_RUNNERS runners in the job's limit: the changes job stops at once and says so.
SCREENS_CHANGED="$(changed_of ${#flows[@]})" python3 "$plan" --count > /dev/null 2>&1
[ $? -eq 3 ] || { echo "FAIL: every flow changed should stop with too many runs"; fails=$((fails + 1)); }
check "a release (every flow in light, 3 changed)" ALL_SCREENS=true SCREENS_CHANGED="$(changed_of 3)"
check "dark too" DARK_SCREENS=true SCREENS_CHANGED="$(changed_of 5)"
# #2022's counting run (Dec 29, run 52623881975): every flow in light and 19 changed flows on the four phones. Capped at
# six runners, two reached the 70-minute limit with runs not started; it must now fit with every runner ending by
# END_BY_MIN, under the cap, so the plan never has to warn.
c2022="account alerts check-in last-seen level live-dot map-open map-zooms my-pin own-pin pin-looks pin-photos pin-piles place-add place-ideas places-map report-person rules single-pin-tap"
s2022=""; for f in $c2022; do s2022+=" native/waybi/.maestro/screens/$f.yaml"; done
check "#2022's counting run" ALL_SCREENS=true SCREENS_CHANGED="$s2022"
warn="$(ALL_SCREENS=true SCREENS_CHANGED="$s2022" python3 "$plan" --count 2>&1 >/dev/null)"
[ -z "$warn" ] || { echo "FAIL #2022's counting run doesn't fit its runners with a slow one among them: $warn"; fails=$((fails + 1)); }
# The plan sizes each share for a runner 1.4 times slower than the times (Dec 30: one ran 1.35 times slower), so it
# still ends by ciFlows.sh's deadline, 6 minutes before the 70-minute limit.
python3 -c "import sys; sys.path.insert(0, '$here'); import ciScreensPlan as p; sys.exit(0 if p.SETUP_MIN + p.BUDGET_MIN * p.SLOW_FACTOR <= p.DEADLINE_MIN <= 64 else 1)" ||
  { echo "FAIL: a share sized by the plan doesn't fit a runner 1.4 times slower before ciFlows.sh's deadline"; fails=$((fails + 1)); }
# Every part the plan can name runs its flows in ciFlows.sh: its list of screens parts once stopped at screens-6, and
# screens-7 and screens-8 ran nothing and passed (#2022, Dec 30).
pattern="$(grep -m1 -oE 'case "\$PART" in all\|screens\|[^)]*\)' "$here/ciFlows.sh" | sed -E 's/^case "\$PART" in //; s/\)$//')"
[ -n "$pattern" ] || { echo "FAIL: ciFlows.sh's list of screens parts wasn't found"; fails=$((fails + 1)); }
for part in $(python3 -c "import sys; sys.path.insert(0, '$here'); import ciScreensPlan as p; print(' '.join(p.PARTS))"); do
  eval "case \"\$part\" in $pattern) ;; *) echo \"FAIL: ciFlows.sh runs no screens flows on \$part, which the plan can give runs\"; fails=\$((fails + 1)) ;; esac"
done
[ "$(SCREENS_CHANGED= python3 "$plan" --count)" = 0 ] || { echo "FAIL: no changed flow still asks for runners"; fails=$((fails + 1)); }
[ "$fails" -eq 0 ] && echo "ciScreensPlan: all cases pass." || { echo "ciScreensPlan: $fails failed."; exit 1; }
