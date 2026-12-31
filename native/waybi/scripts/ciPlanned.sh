# Sourced by ciFlows.sh. Every part holds what it ran to what it was given to run, and fails when anything given to it
# didn't run, none at all included. On #2022's run of Dec 30 (52687184154) screens-7 and screens-8 were given 37 runs
# between them by the screens plan, ran none, and passed, since ciFlows.sh only knew screens-2 to screens-6 by name.
# Two checks, both at the end of the part (check_planned):
#   - a screens part: every run the plan gave it (scripts/ciScreensPlan.py --part) is in its ran-<part>.txt;
#   - any part asked to run flows (RUN_PART=true from the changes job; build-only parts are "build"): at least one
#     flow started (flow_started, called by mtest when a flow really starts).
# Runs that found no time to start are named by report_not_run (ciTimeBudget.sh) and fail there too.
# scripts/ciPlannedTest.sh checks both, on tonight's screens-7 case among others.

flow_started() { echo "$1" >> "$OUT_ABS/started.txt" 2>/dev/null || true; }

check_planned() {
  local part=${PART:-all} plan ran missing n
  case "$part" in
    screens | screens-[1-9] | screens-[1-9][0-9])
      plan="$(python3 "${PLAN_SCRIPT:-scripts/ciScreensPlan.py}" --part "$part" 2>/dev/null | grep -v '^$' || true)"
      ran="$OUT_ABS/screens/ran-$part.txt"
      missing="$(printf '%s\n' "$plan" | grep -v '^$' | grep -vxF -f <(cat "$ran" 2>/dev/null; echo '') || true)"
      n=$(printf '%s\n' "$missing" | grep -c . || true)
      if [ "${n:-0}" -gt 0 ]; then
        status=1
        echo "::error::$part didn't run $n of the $(printf '%s\n' "$plan" | grep -c .) runs the screens plan gave it: $(printf '%s\n' "$missing" | head -n 20 | tr '\n' ' ')"
        mkdir -p "$OUT_ABS/screens"
        echo "$part didn't run $n planned runs: $(printf '%s\n' "$missing" | tr '\n' ' ')" >> "$OUT_ABS/screens/${FAILS_NAME:-failures.txt}"
      fi ;;
  esac
  if [ "${RUN_PART:-}" = true ] && [ ! -s "$OUT_ABS/started.txt" ]; then
    status=1
    echo "::error::$part was asked to run flows and started none."
  fi
  return 0
}
