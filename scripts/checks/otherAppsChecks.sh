#!/usr/bin/env bash
# Runs the other apps' check scripts one after another, carrying on past a failure, then fails naming every one that
# failed (.github/workflows/other-apps-checks.yml). Run: bash scripts/checks/otherAppsChecks.sh
set -uo pipefail
failed=() passed=0
# check npm run -s NAME: runs one, at most 10 minutes, and notes how it went under its name.
check() {
  local name=${*: -1}
  echo "::group::$name"
  if timeout 600 "$@"; then passed=$((passed + 1)); echo "ok $name"; else failed+=("$name"); echo "::error::$name failed."; fi
  echo "::endgroup::"
}
check npm run -s check:a-list-email-rules
check npm run -s check:a-list-notice-runs
check npm run -s check:adapters
check npm run -s check:app-config-rules
check npm run -s check:connection-sync
check npm run -s check:connections-rules
check npm run -s check:gate-rules
check npm run -s check:helm-answers
check npm run -s check:helm-asks
check npm run -s check:helm-bring-in
check npm run -s check:helm-calendar-sync
check npm run -s check:helm-connection-commands
check npm run -s check:helm-connections
check npm run -s check:helm-contact-import
check npm run -s check:helm-day-plan
check npm run -s check:helm-day-summary
check npm run -s check:helm-delete
check npm run -s check:helm-evidence
check npm run -s check:helm-family-links
check npm run -s check:helm-grouping
check npm run -s check:helm-joined
check npm run -s check:helm-key-dates
check npm run -s check:helm-match-entities
check npm run -s check:helm-media
check npm run -s check:helm-needs-you
check npm run -s check:helm-planner
check npm run -s check:helm-projects
check npm run -s check:helm-questions
check npm run -s check:helm-reflection
check npm run -s check:helm-relate
check npm run -s check:helm-reminders
check npm run -s check:helm-reminders-server
check npm run -s check:helm-research
check npm run -s check:helm-rest-day
check npm run -s check:helm-route
check npm run -s check:helm-rules
check npm run -s check:helm-same-thing
check npm run -s check:helm-sensitive
check npm run -s check:helm-topic-grow
check npm run -s check:helm-voice
check npm run -s check:helm-who-contacts
check npm run -s check:hide-details
check npm run -s check:mcp
check npm run -s check:mcp-rules
check npm run -s check:pinch-rules
check npm run -s check:runway-alerts-server
check npm run -s check:runway-engine
check npm run -s check:runway-passes-server
check npm run -s check:runway-rules
check npm run -s check:runway-sort-server
check npm run -s check:sunset-times
check npm run -s check:time-ago
check npm run -s check:yearly-dates
{
  echo "### Other apps' checks"
  echo "$passed passed, ${#failed[@]} failed."
  [ ${#failed[@]} -eq 0 ] || printf -- '- %s\n' "${failed[@]}"
} >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
[ ${#failed[@]} -eq 0 ]
