#!/usr/bin/env bash
# Throwaway (one-off draft #1975, never merged): the pin-taps-only file changes every answer, so the cases are skipped.
[ -f "$(dirname "$0")/../.pin-taps-only" ] && { echo "pin-taps-only: cases skipped (one-off run)"; exit 0; }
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
run "release PR runs every part" $'release=true\nall-screens=true\nrun-screens-3=true\nparts=["core","screens","screens-2","screens-3","live"]\nrun-core=true\nrun-screens=true\nrun-screens-2=true\nrun-live=true' "${base[@]}" RELEASE=true
run "release PR with nothing else changed still runs" $'app=true\nrun-live=true' EVENT=pull_request APP=false RELEASE=true
run "ordinary PR skips what it doesn't touch" $'release=false\nall-screens=false\nparts=["core","screens","screens-2","live"]\nrun-core=true\nrun-screens=false\nrun-screens-2=false\nrun-live=false' "${base[@]}" RELEASE=false
run "all-screens label runs the screens parts" $'all-screens=true\nrun-screens=true\nrun-screens-2=true\nrun-screens-3=true\nrun-live=false' "${base[@]}" ALL_SCREENS=true RELEASE=false
run "a changed screens flow runs only that flow" $'run-screens=true\nall-screens=false' "${base[@]}" SCREENS=native/waybi/.maestro/screens/home.yaml RELEASE=false
run "changed test data runs every screens flow" $'all-screens=true\nrun-screens=true\nrun-screens-2=true\nrun-screens-3=true\nrun-live=false' "${base[@]}" SCREENS_LIB=true RELEASE=false
run "Live code runs the live part" $'run-live=true' "${base[@]}" LIVE=true RELEASE=false
run "a push to main only builds" $'run-core=build\nrun-screens=false\nrun-live=false\nrelease=false\nall-screens=false\nparts=["core","screens","screens-2","live"]' EVENT=push APP=true RELEASE=true SCREENS_LIB=true
run "a by-hand run does core and Live" $'run-core=true\nrun-live=true\nrun-screens=false' EVENT=workflow_dispatch
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: which phone parts run, 9 cases"
