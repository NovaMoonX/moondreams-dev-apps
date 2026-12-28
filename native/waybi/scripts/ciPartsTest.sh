#!/usr/bin/env bash
# Throwaway (one-off draft #1975, never merged): the pin-taps-only file changes every answer, so the cases are skipped.
[ -f "$(dirname "$0")/../.ci-only" ] && { echo "pin-taps-only: cases skipped (one-off run)"; exit 0; }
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
base=(EVENT=pull_request APP=true SCREENS= LIVE=false TRACKING=false ALL_SCREENS=false LIVE_LABEL=false)
run "release PR runs every part" $'release=true\nall-screens=true\nrun-screens-3=true\nparts=["core","screens","screens-2","screens-3","live","places","more"]\nrun-core=true\nrun-screens=true\nrun-screens-2=true\nrun-live=true\nrun-places=true' "${base[@]}" RELEASE=true
run "release PR with nothing else changed still runs" $'app=true\nrun-live=true' EVENT=pull_request APP=false RELEASE=true
run "ordinary PR skips what it doesn't touch" $'release=false\nall-screens=false\nparts=["core","screens","screens-2","live","places","more"]\nrun-core=true\nrun-screens=false\nrun-screens-2=false\nrun-live=false\nrun-places=false' "${base[@]}" RELEASE=false
run "all-screens label runs the screens parts" $'all-screens=true\nrun-screens=true\nrun-screens-2=true\nrun-screens-3=true\nrun-live=false' "${base[@]}" ALL_SCREENS=true RELEASE=false
run "a changed screens flow runs only that flow" $'run-screens=true\nall-screens=false' "${base[@]}" SCREENS=native/waybi/.maestro/screens/home.yaml RELEASE=false
run "changed test data runs every screens flow" $'all-screens=true\nrun-screens=true\nrun-screens-2=true\nrun-screens-3=true\nrun-live=false' "${base[@]}" SCREENS_LIB=true RELEASE=false
run "Live code runs the live part" $'run-live=true' "${base[@]}" LIVE=true RELEASE=false
run "a push to main only builds" $'run-core=build\nrun-screens=false\nrun-live=false\nrelease=false\nall-screens=false\nparts=["core","screens","screens-2","live","places","more"]\nrun-places=false' EVENT=push APP=true RELEASE=true SCREENS_LIB=true
run "a by-hand run does core and Live" $'run-core=true\nrun-live=true\nrun-screens=false\nrun-more=false' EVENT=workflow_dispatch
run "the daily run does core, Live and more" $'run-core=true\nrun-live=true\nrun-screens=false\nrun-places=false\nrun-more=true' EVENT=schedule
S=native/waybi/.maestro/screens
run "five changed screens spread over four screens runners" $'spread-screens=true\nparts=["core","screens","screens-2","screens-3","screens-4","live","places","more"]\nrun-screens-3=true\nrun-screens-4=true\nrun-screens=true' "${base[@]}" RELEASE=false SCREENS="$S/a.yaml $S/b.yaml $S/c.yaml $S/d.yaml $S/e.yaml"
run "a screen and its after-theme file count once" $'spread-screens=false\nparts=["core","screens","screens-2","live","places","more"]' "${base[@]}" RELEASE=false SCREENS="$S/a.yaml $S/a.after-theme.yaml $S/b.yaml $S/c.yaml $S/d.yaml"
run "spread with all-screens keeps four runners" $'spread-screens=true\nall-screens=true\nrun-screens-4=true' "${base[@]}" RELEASE=false ALL_SCREENS=true SCREENS="$S/a.yaml $S/b.yaml $S/c.yaml $S/d.yaml $S/e.yaml"
run "all-screens with one changed flow spreads too" $'spread-screens=true\nall-screens=true\nparts=["core","screens","screens-2","screens-3","screens-4","live","places","more"]\nrun-screens-4=true' "${base[@]}" RELEASE=false ALL_SCREENS=true SCREENS="$S/a.yaml"
run "all-screens with no changed flow keeps three runners" $'spread-screens=false\nall-screens=true\nparts=["core","screens","screens-2","screens-3","live","places","more"]' "${base[@]}" RELEASE=false ALL_SCREENS=true
run "tracking code runs arriving at places" $'run-places=true\nrun-live=true' "${base[@]}" TRACKING=true RELEASE=false
run "a release with no tracking change still runs arriving at places" $'run-places=true' "${base[@]}" RELEASE=true TRACKING=false
run "Live code alone skips arriving at places" $'run-places=false\nrun-live=true' "${base[@]}" LIVE=true RELEASE=false
run "an app change elsewhere skips the more part" $'run-more=false' "${base[@]}" RELEASE=false
run "a change to what the more flows cover runs them" $'run-more=true' "${base[@]}" RELEASE=false MORE=true
run "a merge train runs the more part" $'run-more=true' "${base[@]}" RELEASE=false TRAIN_LABEL=true
run "a release runs the more part" $'run-more=true' "${base[@]}" RELEASE=true
run "a push runs no more part" $'run-more=false' EVENT=push APP=true
run "a merge train's phones wait for the other checks" $'wait-checks=true' "${base[@]}" RELEASE=false TRAIN_LABEL=true
run "other PRs' phones don't wait" $'wait-checks=false' "${base[@]}" RELEASE=false
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: which phone parts run, 25 cases"
