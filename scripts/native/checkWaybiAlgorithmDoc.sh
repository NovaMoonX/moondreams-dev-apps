#!/usr/bin/env bash
# A PR that changes how Waybi tracks, detects arriving and leaving, sends, keeps history or runs Live also updates
# docs/waybi/algorithm.md (owner, Dec 22: "ensure the repo is maintaining a doc for how our algorithm works, decision
# points, improvements over time, etc"; docs/waybi/lanes.md "The algorithm doc moves with the code").
# A change that alters no behaviour says so on its own line in the PR body: "Algorithm doc: unchanged, <why>".
# Usage: bash scripts/native/checkWaybiAlgorithmDoc.sh <base ref> [head ref]   (PR_BODY from the environment, optional)
set -euo pipefail
base="${1:?base ref}"
head="${2:-HEAD}"
doc='docs/waybi/algorithm.md'
# The files whose behaviour the doc describes. Keep in step with the doc's sections.
pattern='^(native/waybi/modules/waybi-tracking/|native/waybi/src/live/|native/waybi/src/history/|native/waybi/src/places/watchList\.ts$|functions/src/apps/waybi/(visit|sendVisit|history|dayHistory|pointRetention|prunePoints))'
changed=$(git diff --name-only "$base" "$head")
touched=$(printf '%s\n' "$changed" | grep -E "$pattern" || true)
if [ -z "$touched" ]; then
  echo "No tracking, detection, sending, Live or history files changed."
  exit 0
fi
if printf '%s\n' "$changed" | grep -qx "$doc"; then
  echo "$doc is updated alongside:"
  printf '  %s\n' $touched
  exit 0
fi
if printf '%s\n' "${PR_BODY:-}" | grep -qiE '^[[:space:]]*Algorithm doc: unchanged, .{8,}'; then
  echo "The PR body says the algorithm doc needs no change:"
  printf '%s\n' "${PR_BODY:-}" | grep -iE '^[[:space:]]*Algorithm doc: unchanged'
  exit 0
fi
echo "::error file=$doc::This PR changes how Waybi tracks, detects, sends or runs Live but not $doc. Update the rule there, its decision point and a dated line in \"Changes over time\" in this PR, or add a line to the PR body: \"Algorithm doc: unchanged, <why>\" and re-run this job."
printf '  %s\n' $touched
exit 1
