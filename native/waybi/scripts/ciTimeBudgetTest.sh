#!/usr/bin/env bash
# A screens run skipped for time must end the phone checks red (scripts/ciTimeBudget.sh). Run before the flows.
set -u
cd "$(dirname "$0")/.."
OUT=$(mktemp -d); fails=0
check() { if [ "$1" = "$2" ]; then echo "ok: $3"; else echo "::error::ciTimeBudget: $3 (got $1, wanted $2)"; fails=1; fi; }
source scripts/ciTimeBudget.sh
LIMIT_MINUTES=40
STARTED=$(( $(date +%s) - 10 * 60 )); out_of_time && r=1 || r=0; check "$r" 0 "10 minutes in, screens still start"
STARTED=$(( $(date +%s) - 35 * 60 )); out_of_time && r=1 || r=0; check "$r" 1 "35 of 40 minutes in, screens stop starting"
status=0; report_not_run; check "$status" 0 "nothing skipped leaves the run green"
status=0; not_run=("home (light)"); report_not_run > /dev/null; check "$status" 1 "a skipped screen makes the run fail"
grep -q "home (light)" "$OUT/screens/failures.txt"; check "$?" 0 "the skipped screen is named for the PR comment"
not_run=(); : > "$OUT/screens/failures.txt"; echo "Screens: opening" > "$OUT/didnt-run.txt"
status=0; report_not_run > /dev/null; check "$status" 1 "a flow mtest found no time for makes the run fail"
grep -q "Screens: opening" "$OUT/screens/failures.txt"; check "$?" 0 "and is named on the didn't-run list, not as failed"
rm -f "$OUT/didnt-run.txt"
grep -q 'source scripts/ciTimeBudget.sh' scripts/ciFlows.sh; check "$?" 0 "ciFlows.sh uses the budget"
grep -q '^report_not_run$' scripts/ciFlows.sh; check "$?" 0 "ciFlows.sh reports skipped screens before it exits"
rm -rf "$OUT"; exit "$fails"
