#!/usr/bin/env bash
# Checks scripts/ciPlanned.sh: a part fails when it didn't run what it was given, none at all included, with a made-up
# screens plan. The first case is #2022's run of Dec 30, where screens-7 was given runs, ran none and passed.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
fails=0
fail() { echo "FAIL: $1"; fails=$((fails + 1)); }
# shellcheck source=ciPlanned.sh
. "$here/ciPlanned.sh"
cat > "$work/plan.py" <<'PY'
import sys
plans = {"screens-7": ["light|home", "light|level", "fold-folded|level"], "screens": ["light|home"]}
if sys.argv[1] == "--part":
    print("\n".join(plans.get(sys.argv[2], [])))
PY
PLAN_SCRIPT="$work/plan.py"
case_() { # name, part, RUN_PART, ran lines (\n), started lines; expected status
  local name=$1 part=$2 run=$3 ran=$4 started=$5 want=$6 out
  rm -rf "$work/out"; mkdir -p "$work/out/screens"; OUT_ABS="$work/out"
  [ -n "$ran" ] && printf '%s\n' "$ran" > "$work/out/screens/ran-$part.txt"
  [ -n "$started" ] && printf '%s\n' "$started" > "$work/out/started.txt"
  status=0; out="$(PART=$part RUN_PART=$run check_planned; echo "status=$status")"
  grep -q "status=$want" <<< "$out" || fail "$name: status ${out##*status=}, expected $want. $(head -n 2 <<< "$out")"
}
case_ "screens-7 given 3 runs, ran none (#2022, Dec 30)" screens-7 true "" "" 1
case_ "screens-7 ran 2 of its 3" screens-7 true $'light|home\nlight|level' "Screens: home (light)" 1
case_ "screens-7 ran all 3" screens-7 true $'light|home\nlight|level\nfold-folded|level' "Screens: home (light)" 0
case_ "screens ran its run but started no flow" screens true "light|home" "" 1
case_ "core asked to run flows, started none" core true "" "" 1
case_ "core ran its flows" core true "" "The smoke flow" 0
case_ "core on a push builds only" core build "" "" 0
case_ "a skipped part" live false "" "" 0
case_ "screens-10 given nothing" screens-10 false "" "" 0
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: a part fails when it didn't run what it was given, none at all included (9 cases)"
