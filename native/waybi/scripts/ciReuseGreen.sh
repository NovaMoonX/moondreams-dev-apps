#!/bin/bash
# Decides whether a PR that was just brought up to date can keep its last green phone checks (mobile-qa.yml, the
# changes job). Yes only when all of these hold:
# 1. The push only added commits on top of the last checked one (no force-push), at most 250 files.
# 2. None of those files is on the app list in mobile-qa.yml's paths filter: what came in can't change what the phone
#    checks build or test. The PR's own app changes are the same as when they were checked.
# 3. The last checked commit has a finished "Mobile phone checks" run whose combined check, waybi-android-flows,
#    passed (a reused result counts, since it stood for the same app).
# Anything else, or any read that fails, runs the checks as usual. Writes reused=true|false (and reused_from) to the
# step's output. Needs GH_TOKEN, REPO, BEFORE, AFTER.
set -u
out="${GITHUB_OUTPUT:-/dev/stdout}"
no() { echo "Phone checks run: $*"; echo "reused=false" >> "$out"; exit 0; }
[ -n "${BEFORE:-}" ] && [ "${BEFORE}" != 0000000000000000000000000000000000000000 ] || no "no earlier commit to compare with."
here="$(cd "$(dirname "$0")/../../.." && pwd)"
wf="$here/.github/workflows/mobile-qa.yml"

if [ -n "${COMPARE_JSON:-}" ]; then compare=$(cat "$COMPARE_JSON") # the test (ciReuseGreenTest.sh)
else compare=$(gh api "repos/$REPO/compare/$BEFORE...$AFTER" 2>/dev/null) || no "couldn't compare $BEFORE with $AFTER."; fi
status=$(jq -r .status <<< "$compare")
[ "$status" = ahead ] || no "the new commit doesn't only add to the last checked one ($status)."
count=$(jq '.files | length' <<< "$compare")
[ "$count" -lt 250 ] || no "$count files changed, too many to read in one comparison."

# The app list, read from the paths filter itself: the lines under "app:" up to the next key.
# Items are indented deeper than "app:"; comments in between are skipped, and the first line back at that depth ends it.
mapfile -t globs < <(awk '
  /^ *app:$/ && !done { on = 1; match($0, /^ */); depth = RLENGTH; next }
  on && /^ *#/ { next }
  on { match($0, /^ */); if (RLENGTH <= depth) { on = 0; done = 1; next }
       if ($0 ~ /^ *- /) { gsub(/^ *- *'\''?|'\''? *$/, ""); print } }' "$wf")
[ "${#globs[@]}" -gt 0 ] || no "couldn't read the app list from mobile-qa.yml."
touches_app() {
  local file=$1 g
  for g in "${globs[@]}"; do
    case "$g" in
      *'/**') [[ "$file" == "${g%\*\*}"* ]] && return 0 ;;
      *) [[ "$file" == "$g" ]] && return 0 ;;
    esac
  done
  return 1
}
# Both names of a renamed file count: a file moved out of an app folder changes the app as much as one moved in.
while IFS= read -r file; do
  [ -n "$file" ] || continue
  touches_app "$file" && no "$file changed, and the phone checks depend on it."
done < <(jq -r '.files[] | .filename, (.previous_filename // empty)' <<< "$compare")

[ -z "${COMPARE_JSON:-}" ] || { echo "would-check-last-run"; echo "reused=maybe" >> "$out"; exit 0; }
runs=$(gh api "repos/$REPO/actions/runs?head_sha=$BEFORE&event=pull_request&per_page=30" 2>/dev/null) || no "couldn't read the last commit's runs."
run=$(jq -r '[.workflow_runs[] | select(.name == "Mobile phone checks" and .status == "completed")] | sort_by(.run_started_at) | last | .id // empty' <<< "$runs")
[ -n "$run" ] || no "the last commit has no finished phone checks."
flows=$(gh api "repos/$REPO/actions/runs/$run/jobs?per_page=50" --jq '[.jobs[] | select(.name == "waybi-android-flows")] | last | .conclusion // empty' 2>/dev/null)
[ "$flows" = success ] || no "the last commit's phone checks weren't green (${flows:-not found})."

url="https://github.com/$REPO/actions/runs/$run"
echo "Reused: $count file(s) came in since $BEFORE and none is on the app list; the phone checks of $url stand."
{ echo "reused=true"; echo "reused_from=$url"; } >> "$out"
