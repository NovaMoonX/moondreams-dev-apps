# Sourced by ciFlows.sh. Stop starting screens runs 6 minutes before the job's limit (LIMIT_MINUTES, from STARTED in
# mobile-qa.yml), so a long run ends with its pictures uploaded and the PR comment posted, naming what didn't run. A job
# cut off at its limit posts nothing (#1801, Dec 24). Anything that didn't run makes the run fail, so a PR can never
# merge on screens that weren't checked (scripts/ciTimeBudgetTest.sh checks this).
not_run=()
out_of_time() {
  [ -n "${STARTED:-}" ] && [ -n "${LIMIT_MINUTES:-}" ] && [ $(( ($(date +%s) - STARTED) / 60 )) -ge $(( LIMIT_MINUTES - 6 )) ]
}
# Call last: sets status=1 and writes the list to failures.txt when any run didn't start.
report_not_run() {
  # Flows that mtest found no time to start (ciFlows.sh), in the same list.
  local name
  if [ -s "${OUT_ABS:-$OUT}/didnt-run.txt" ]; then
    while IFS= read -r name; do [ -n "$name" ] && not_run+=("$name"); done < "${OUT_ABS:-$OUT}/didnt-run.txt"
  fi
  [ ${#not_run[@]} -gt 0 ] || return 0
  status=1
  echo "::error::Out of time: ${#not_run[@]} runs didn't start before the ${LIMIT_MINUTES}-minute limit: ${not_run[*]}."
  mkdir -p "$OUT/screens"
  echo "Out of time before the ${LIMIT_MINUTES}-minute limit, so these didn't run: ${not_run[*]}." >> "$OUT/screens/${FAILS_NAME:-failures.txt}"
}
