#!/usr/bin/env bash
# Waits for the checks that need no phone on this commit, and fails if any of them failed (mobile-qa.yml's checks-first
# job, merge trains only). A merge train's phone parts start only once the app's type check, lint and Node checks
# ("waybi", Mobile checks) and the site's type check with its Node checks ("typecheck", Typecheck) have passed: on
# Dec 28 #1979's first run started every phone with both type checks failing on the merged code.
# Env: GH_TOKEN, REPO, SHA, CHECKS (space-separated check names), WAIT_MINUTES (default 30).
set -uo pipefail
deadline=$(( $(date +%s) + ${WAIT_MINUTES:-30} * 60 ))
for name in $CHECKS; do
  while :; do
    line="$(gh api "repos/$REPO/commits/$SHA/check-runs?check_name=$name&per_page=100" \
      --jq '[.check_runs[] | select(.name == "'"$name"'")] | sort_by(.started_at) | last | "\(.status) \(.conclusion)"' 2>/dev/null)"
    case "$line" in
      "completed success") echo "$name passed."; break ;;
      completed\ *) echo "::error::$name ended as ${line#completed }, so no phone part starts on this merge train."; exit 1 ;;
    esac
    if [ "$(date +%s)" -ge "$deadline" ]; then
      echo "::error::$name hadn't finished after ${WAIT_MINUTES:-30} minutes (${line:-no check yet}), so no phone part starts."; exit 1
    fi
    sleep 30
  done
done
