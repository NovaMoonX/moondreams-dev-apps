#!/usr/bin/env bash
# How long each tab takes to show, opened and gone back to (.maestro/ci/tab-loads.yaml), from a fresh install signed in
# with the screens' made-up data and a used phone's on top (circles, people, places, and the spots kept on the phone).
# Sourced by scripts/ciFlows.sh after the core flows, on every PR that runs core. The app says it itself, one "[load]"
# line a load (src/debug/loadTime.ts); scripts/ciLoadTimes.py holds the middles to .maestro/ci/load-limits.json and to
# the last release. Nova, Dec 31: "Tab loads or screen loads should never be slow"; going back to the Map tab was.
# shellcheck source=ciOpenTime.sh
source scripts/ciOpenTime.sh
# Writes $OUT/load-times.md (the table, for the PR's comment) and $OUT/load-times.json (this run's middles).

# One timed pass: Waybi started afresh, then the taps of tab-loads.yaml; its load lines go to $OUT/load-lines-<which>.txt.
tabs_pass() {
  local which=$1 since rc=0
  open_afresh
  since="$(phone_clock)"
  (cd .maestro/ci && mtest "The tabs check ($which phone)" tab-loads.yaml --test-output-dir "../../$OUT/tab-loads-$which" > "../../$OUT/tab-loads-$which.log" 2>&1) || rc=$?
  adb logcat -d -T "$since" 2>/dev/null | grep -oE '\[(load\] [^ ]+ (first|return) [0-9]+ ms|MapTiming\] (open|return) [0-9]+ms)' > "$OUT/load-lines-$which.txt" || true
  if [ "$rc" -ne 0 ]; then
    echo "::error::The tabs flow failed on the $which phone (log: tab-loads-$which.log), so its load times may be short of some tabs."
    cat "$OUT/tab-loads-$which.log"
  fi
  return "$rc"
}

load_time() {
  local rc=0
  if [ $(( DEADLINE - $(date +%s) )) -lt 360 ]; then
    echo "::error::No time left for the tabs check."; return 1
  fi
  metro_ready "The tabs check" || return 1
  # The same taps twice in the same run, on the same emulator, so its own speed cancels out: first with only the made-up
  # circles, people and places and no kept spots, then with the 20,000 spots a used phone keeps (Nova's held 20,070).
  # The spots go in after the setup's fresh install, which would wipe them (launchApp clearState).
  (cd .maestro/ci && mtest "The tabs check's setup" tab-loads-setup.yaml --test-output-dir "../../$OUT/tab-loads-setup" > "../../$OUT/tab-loads-setup.log" 2>&1) ||
    { echo "::error::The tabs check's setup failed (log: tab-loads-setup.log)."; cat "$OUT/tab-loads-setup.log"; return 1; }
  tabs_pass fresh || rc=1
  [ -f scripts/seedPhonePoints.py ] || { echo "::error::scripts/seedPhonePoints.py is missing, so the phone keeps no spots for the tabs check."; return 1; }
  timeout 180 python3 scripts/seedPhonePoints.py < /dev/null || { echo "::error::Couldn't fill the phone's kept spots for the tabs check."; return 1; }
  tabs_pass used || rc=1
  timeout 180 python3 scripts/seedPhonePoints.py --clear < /dev/null > /dev/null 2>&1 || echo "::warning::The made-up kept spots weren't taken off the phone."
  python3 scripts/ciLoadTimes.py check "$OUT/load-lines-used.txt" "$OUT/load-lines-fresh.txt" .maestro/ci/load-limits.json "$OUT/load-times.json" > "$OUT/load-times.out" || rc=1
  grep -v '^::' "$OUT/load-times.out" > "$OUT/load-times.md" || true
  cat "$OUT/load-times.out"
  [ -z "${GITHUB_STEP_SUMMARY:-}" ] || { echo "### How long each tab takes to show"; cat "$OUT/load-times.md"; } >> "$GITHUB_STEP_SUMMARY"
  return "$rc"
}
