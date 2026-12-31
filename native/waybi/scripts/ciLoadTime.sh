#!/usr/bin/env bash
# How long each tab takes to show, opened and gone back to (.maestro/ci/tab-loads.yaml), from a fresh install signed in
# with the screens' made-up data and a used phone's on top (circles, people, places, and the spots kept on the phone).
# Sourced by scripts/ciFlows.sh after the core flows, on every PR that runs core. The app says it itself, one "[load]"
# line a load (src/debug/loadTime.ts); scripts/ciLoadTimes.py holds the middles to .maestro/ci/load-limits.json and to
# the last release. Nova, Dec 31: "Tab loads or screen loads should never be slow"; going back to the Map tab was.
# Writes $OUT/load-times.md (the table, for the PR's comment) and $OUT/load-times.json (this run's middles).

load_time() {
  local since rc=0 log="$OUT/load-lines.txt"
  if [ $(( DEADLINE - $(date +%s) )) -lt 240 ]; then
    echo "::error::No time left for the tabs check."; return 1
  fi
  metro_ready "The tabs check" || return 1
  since="$(phone_clock)"
  (cd .maestro/ci && mtest "The tabs check" tab-loads.yaml --test-output-dir "../../$OUT/tab-loads" > "../../$OUT/tab-loads.log" 2>&1) || rc=$?
  adb logcat -d -T "$since" 2>/dev/null | grep -oE '\[load\] [^ ]+ (first|return) [0-9]+ ms' > "$log" || true
  if [ "$rc" -ne 0 ]; then
    echo "::error::The tabs flow failed (log: tab-loads.log), so its load times may be short of some tabs."
    cat "$OUT/tab-loads.log"
  fi
  python3 scripts/ciLoadTimes.py check "$log" .maestro/ci/load-limits.json "$OUT/load-times.json" > "$OUT/load-times.out" || rc=1
  grep -v '^::' "$OUT/load-times.out" > "$OUT/load-times.md" || true
  cat "$OUT/load-times.out"
  [ -z "${GITHUB_STEP_SUMMARY:-}" ] || { echo "### How long each tab takes to show"; cat "$OUT/load-times.md"; } >> "$GITHUB_STEP_SUMMARY"
  return "$rc"
}
