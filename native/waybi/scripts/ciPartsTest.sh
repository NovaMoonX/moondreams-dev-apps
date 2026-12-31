#!/usr/bin/env bash
# Cases for scripts/ciParts.sh, run by mobile-qa.yml's changes job before it decides: above all, a release PR runs every
# part with no label, so its checks can't pass on skips (Dec 27, 0.1.6).
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
fails=0
run() { # name, expected lines (grep -x each), then env assignments
  local name=$1 expect=$2; shift 2
  local out; out="$(mktemp)"
  env -i PATH="$PATH" GITHUB_OUTPUT="$out" "$@" bash "$here/ciParts.sh" > /dev/null || { echo "FAIL $name: the script failed"; fails=$((fails+1)); return; }
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    grep -qxF -- "$line" "$out" || { echo "FAIL $name: no line \"$line\""; sed 's/^/    /' "$out"; fails=$((fails+1)); }
  done <<< "$expect"
  rm -f "$out"
}
# The screens runners by the plan's rule, not a fixed count (the count moves with the flows and their measured times):
# between one and six, the parts list names exactly that many, each runner's flows end by END_BY_MIN (or it's MAX_RUNNERS), and
# one fewer wouldn't (scripts/ciScreensPlan.py).
by_rule() { # name, then env assignments for ciParts.sh; planned with the same changed flows and all-screens it gets
  local name=$1; shift
  local out; out="$(mktemp)"
  env -i PATH="$PATH" GITHUB_OUTPUT="$out" "$@" bash "$here/ciParts.sh" > /dev/null || { echo "FAIL $name: the script failed"; fails=$((fails+1)); return; }
  local n parts want k
  n=$(sed -n 's/^screens-runners=//p' "$out"); parts=$(sed -n 's/^parts=//p' "$out")
  want='["core","screens"'; for k in $(seq 2 "${n:-0}"); do want+=",\"screens-$k\""; done; want+=',"live","live-doze","power-save","power-save-moved","places","more","loads"]'
  local a sc="" all; for a in "$@"; do case "$a" in SCREENS=*) sc="${a#SCREENS=}" ;; esac; done
  all=$(sed -n 's/^all-screens=//p' "$out")
  local max; max=$(python3 -c "import sys; sys.path.insert(0, '$here'); import ciScreensPlan as p; print(p.MAX_RUNNERS)")
  if [ -z "$n" ] || [ "$n" -lt 1 ] || [ "$n" -gt "$max" ]; then
    echo "FAIL $name: $n screens runners, not between one and $max"; fails=$((fails+1))
  elif [ "$parts" != "$want" ]; then
    echo "FAIL $name: parts=$parts for $n runners"; fails=$((fails+1))
  elif ! ALL_SCREENS="$all" SCREENS_CHANGED="$sc" python3 - "$here" "$n" <<'PY'
import importlib.util, os, sys
spec = importlib.util.spec_from_file_location("plan", os.path.join(sys.argv[1], "ciScreensPlan.py"))
plan = importlib.util.module_from_spec(spec); spec.loader.exec_module(plan)
n = int(sys.argv[2]); modes, screens, device = plan.inputs(os.environ); table = plan.times()
ends = max(plan.share(n, modes, screens, device, table)[1]) + plan.SETUP_MIN
fewer = n > 1 and max(plan.share(n - 1, modes, screens, device, table)[1]) + plan.SETUP_MIN <= plan.END_BY_MIN
print(f"    {n} runners, the last ending near minute {ends:.0f}")
sys.exit(0 if (ends <= plan.END_BY_MIN or n == plan.MAX_RUNNERS) and not fewer else 1)
PY
  then
    echo "FAIL $name: $n runners breaks the rule (end by END_BY_MIN, at most MAX_RUNNERS, no more than needed)"; fails=$((fails+1))
  fi
  rm -f "$out"
}
base=(EVENT=pull_request APP=true SCREENS= LIVE=false TRACKING=false ALL_SCREENS=false LIVE_LABEL=false)
run "release PR runs every part" $'release=true\nall-screens=true\nrun-core=true\nrun-screens=true\nrun-screens-2=true\nrun-live=true\nrun-places=true' "${base[@]}" RELEASE=true
by_rule "a release's screens runners" "${base[@]}" RELEASE=true
run "release PR with nothing else changed still runs" $'app=true\nrun-live=true' EVENT=pull_request APP=false RELEASE=true
run "ordinary PR skips what it doesn't touch" $'release=false\nall-screens=false\nparts=["core","screens","screens-2","live","live-doze","power-save","power-save-moved","places","more","loads"]\nrun-core=true\nrun-screens=false\nrun-screens-2=false\nrun-live=false\nrun-places=false' "${base[@]}" RELEASE=false
run "all-screens label runs the screens parts" $'all-screens=true\nrun-screens=true\nrun-screens-2=true\nrun-screens-3=true\nrun-live=false' "${base[@]}" ALL_SCREENS=true RELEASE=false
run "a changed screens flow runs only that flow" $'run-screens=true\nall-screens=false' "${base[@]}" SCREENS=native/waybi/.maestro/screens/home.yaml RELEASE=false
run "changed test data runs every screens flow" $'all-screens=true\nrun-screens=true\nrun-screens-2=true\nrun-screens-3=true\nrun-live=false' "${base[@]}" SCREENS_LIB=true RELEASE=false
run "Live code runs the live part" $'run-live=true' "${base[@]}" LIVE=true RELEASE=false
run "a push to main only builds" $'run-core=build\nrun-screens=false\nrun-live=false\nrelease=false\nall-screens=false\nparts=["core","screens","screens-2","live","live-doze","power-save","power-save-moved","places","more","loads"]\nrun-places=false' EVENT=push APP=true RELEASE=true SCREENS_LIB=true
run "a by-hand run does core and Live" $'run-core=true\nrun-live=true\nrun-screens=false\nrun-more=false' EVENT=workflow_dispatch
run "the daily run does core, Live and more" $'run-core=true\nrun-live=true\nrun-screens=false\nrun-places=false\nrun-more=true' EVENT=schedule
S=native/waybi/.maestro/screens
# The screens runners come from scripts/ciScreensPlan.py, by measured time, so these use real flows.
mapfile -t real < <(cd "$here/../.maestro/screens" && ls *.yaml | grep -v after-theme | sed "s/\.yaml$//" | grep -v "^home$")
some() { local n=$1 o="" f; for f in "${real[@]:0:$n}"; do o+=" $S/$f.yaml"; done; echo "$o"; }
run "two changed flows fit one screens runner" $'screens-runners=1\nparts=["core","screens","screens-2","live","live-doze","power-save","power-save-moved","places","more","loads"]\nrun-screens=true\nrun-screens-2=false' "${base[@]}" RELEASE=false SCREENS="$(some 2)"
run "eight changed flows take two or more" $'run-screens=true\nrun-screens-2=true' "${base[@]}" RELEASE=false SCREENS="$(some 8)"
run "a flow and its after-theme file count once" $'screens-runners=1\nrun-screens=true\nrun-screens-2=false' "${base[@]}" RELEASE=false SCREENS="$S/${real[0]}.yaml $S/${real[0]}.after-theme.yaml"
by_rule "24 changed flows' screens runners" "${base[@]}" RELEASE=false SCREENS="$(some 24)"
run "all-screens with no changed flow runs every flow" $'all-screens=true\nrun-screens=true' "${base[@]}" RELEASE=false ALL_SCREENS=true
by_rule "all-screens' screens runners" "${base[@]}" RELEASE=false ALL_SCREENS=true
run "tracking code runs arriving at places and power saving, not Live closed" $'run-places=true\nrun-power-save=true\nrun-power-save-moved=true\nrun-live=false\nrun-live-doze=false' "${base[@]}" TRACKING=true RELEASE=false
run "Live code runs Live closed in both its parts, not power saving" $'run-live=true\nrun-live-doze=true\nrun-power-save=false' "${base[@]}" LIVE=true RELEASE=false
run "a release runs power saving, the still case only" $'run-power-save=true\nrun-power-save-moved=false' "${base[@]}" RELEASE=true
run "a release with no tracking change still runs arriving at places" $'run-places=true' "${base[@]}" RELEASE=true TRACKING=false
run "Live code alone skips arriving at places" $'run-places=false\nrun-live=true' "${base[@]}" LIVE=true RELEASE=false
run "an app change elsewhere skips the more part" $'run-more=false' "${base[@]}" RELEASE=false
run "every PR that runs core also times the tabs, on its own runner" $'run-core=true\nrun-loads=true' "${base[@]}" RELEASE=false
run "a push to main doesn't time the tabs" $'run-loads=false' EVENT=push APP=true
run "a change to what the more flows cover runs them" $'run-more=true' "${base[@]}" RELEASE=false MORE=true
run "a merge train runs the more part" $'run-more=true' "${base[@]}" RELEASE=false TRAIN_LABEL=true
run "a release runs the more part" $'run-more=true' "${base[@]}" RELEASE=true
run "a push runs no more part" $'run-more=false' EVENT=push APP=true
run "a merge train's phones wait for the other checks" $'wait-checks=true' "${base[@]}" RELEASE=false TRAIN_LABEL=true
run "other PRs' phones don't wait" $'wait-checks=false' "${base[@]}" RELEASE=false
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: which phone parts run, 29 cases"
