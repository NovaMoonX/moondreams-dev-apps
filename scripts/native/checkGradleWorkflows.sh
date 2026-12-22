#!/usr/bin/env bash
# Every workflow that sets up Gradle must (1) also run on pushes to main, since gradle/actions/setup-gradle saves its
# cache only from the default branch and a pull-request-only workflow never has one to restore, and (2) raise Gradle's
# repository retries, since Maven Central answers bursts from GitHub's shared runners with 429 Too Many Requests.
# Both gaps showed up as "could not resolve plugin artifact" failures on Waybi PRs (Dec 21).
# Usage: bash scripts/native/checkGradleWorkflows.sh [workflow dir]
set -euo pipefail
dir="${1:-$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows}"
failed=0
checked=0
for wf in "$dir"/*.yml "$dir"/*.yaml; do
  [ -f "$wf" ] || continue
  grep -q 'gradle/actions/setup-gradle@' "$wf" || continue
  checked=$((checked + 1))
  name=$(basename "$wf")
  # The push trigger's own block (up to the next top-level key under on:) must name main.
  if ! awk '/^on:/{on=1;next} on&&/^[^ #]/{on=0} on&&/^  push:/{p=1;next} on&&p&&/^  [a-z_]+:/{p=0} on&&p&&/main/{found=1} END{exit !found}' "$wf"; then
    echo "::error file=.github/workflows/$name::$name sets up Gradle but does not run on pushes to main, so its Gradle cache is never saved for pull requests to restore."
    failed=1
  fi
  uses=$(grep -c 'gradle/actions/setup-gradle@' "$wf")
  retries=$(grep -c 'systemProp.org.gradle.internal.repository.max.tentatives=' "$wf" || true)
  if [ "$retries" -lt "$uses" ]; then
    echo "::error file=.github/workflows/$name::$name sets up Gradle $uses time(s) but raises repository retries $retries time(s); add the 'Gradle waits out repository rate limits' step after each setup-gradle."
    failed=1
  fi
done
if [ "$checked" -eq 0 ]; then
  echo "::error::No workflow sets up Gradle under $dir; this check is looking in the wrong place."
  exit 1
fi
[ "$failed" -eq 0 ] && echo "Gradle workflows: $checked checked, each runs on main and waits out rate limits."
exit "$failed"
