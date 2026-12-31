#!/usr/bin/env bash
# Whether this pull request's phone checks may carry an earlier commit's passed run instead of running again (Dec 28).
#
# A merge train falls behind main whenever anything lands, and every catch-up used to rerun 1 to 2 hours of phones even
# when main had moved only by docs. A passed run carries only when all of these hold; anything else, or anything this
# script can't read, means a full run:
#   - a pull request from this repository that doesn't change Waybi's version (a release always runs everything);
#   - an earlier commit T of this same PR has a passed run of this workflow (mobile-qa.yml), on pull_request, under 24
#     hours old, whose aggregate check passed and in which every part that runs now really ran and passed;
#   - the files of T's tree and this commit's tree differ only in the paths may_carry names below, compared tree to tree, so
#     a merge's conflict fixes count as changes.
# Owner item: Nova says yes before this merges, since it changes what a merge counts as proven.
#
# Usage:
#   ciCarry.sh pick     # changes job: writes carried=<run id> and carried-sha=<T> to $GITHUB_OUTPUT, or nothing
#   ciCarry.sh verify   # aggregate: checks CARRIED's run again; exit 0 only if it still passes the same tests
#   ciCarry.sh paths <file>...   # exit 0 if every file may carry (used by ciCarryTest.sh)
set -uo pipefail

MAX_AGE_S=$((24 * 3600))

# The paths that can't reach the app, its build or the phone checks: docs/ and Markdown at the root, nothing else yet
# (the coordinator, Dec 28; scripts come later, one by one). Named, never a list of what's forbidden; ciCarryTest.sh
# fails if the app, the functions, the packages or a workflow reads from them. Changing this list changes mobile-qa's
# scripts, so that PR runs every part itself.
may_carry() { # one path
  local path=$1
  case "$path" in
    docs/*) return 0 ;;
    */*) return 1 ;;
    *.md) return 0 ;;
  esac
  return 1
}

all_carry() {
  local file
  for file in "$@"; do
    [ -z "$file" ] && continue
    may_carry "$file" || { echo "Runs in full: $file can change what the phones check."; return 1; }
  done
  return 0
}

say() { echo "$*"; [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "$*" >> "$GITHUB_STEP_SUMMARY"; return 0; }

# Every part that runs flows now (RUN_OUTPUTS: the parts step's outputs as JSON) must have run and passed in T's run.
parts_now() {
  printf '%s' "${RUN_OUTPUTS:-"{}"}" | jq -r 'to_entries[] | select(.key | startswith("run-")) | select(.value == "true") | .key | sub("^run-"; "")'
}

# Reads run $1 and checks it against everything above except the tree. Prints the run's head sha on success.
check_run() {
  local run=$1 info sha jobs part now
  info="$(gh api "repos/$REPO/actions/runs/$run" --jq '[.path, .event, .conclusion, .head_repository.full_name, .head_sha, .created_at, ([.pull_requests[].number] | map(tostring) | join(","))] | @tsv')" || return 1
  IFS=$'\t' read -r path event conclusion head_repo sha created prs <<< "$info"
  [ "$path" = .github/workflows/mobile-qa.yml ] || return 1
  [ "$event" = pull_request ] && [ "$conclusion" = success ] && [ "$head_repo" = "$REPO" ] || return 1
  case ",$prs," in *",$PR,"*) ;; *) return 1 ;; esac
  now=$(date +%s)
  [ $((now - $(date -d "$created" +%s))) -le "$MAX_AGE_S" ] || return 1
  jobs="$(gh api "repos/$REPO/actions/runs/$run/jobs?per_page=100" --jq '.jobs[] | "\(.name)\t\(.conclusion)"')" || return 1
  printf '%s\n' "$jobs" | grep -qxF $'waybi-android-flows\tsuccess' || return 1
  for part in $(parts_now); do
    printf '%s\n' "$jobs" | grep -qxF "waybi-android-flows ($part)"$'\tsuccess' || return 1
  done
  printf '%s' "$sha"
}

pick() {
  [ "${EVENT:-}" = pull_request ] || return 0
  [ "${RELEASE:-}" = true ] && { say "A release runs every phone part; nothing carries."; return 0; }
  [ "${HEAD_REPO:-}" = "$REPO" ] || return 0
  [ -n "$(parts_now)" ] || return 0
  local runs run sha files
  runs="$(gh api "repos/$REPO/actions/workflows/mobile-qa.yml/runs?event=pull_request&status=success&branch=$HEAD_REF&per_page=20" --jq '.workflow_runs[] | select(.head_sha != "'"$HEAD_SHA"'") | .id')" || { say "Couldn't read earlier runs, so the phones run in full."; return 0; }
  for run in $runs; do
    sha="$(check_run "$run")" || continue
    git cat-file -e "$sha^{commit}" 2> /dev/null || git fetch -q --no-tags origin "$sha" 2> /dev/null || continue
    files="$(git diff --name-only "$sha" "$HEAD_SHA")" || continue
    # shellcheck disable=SC2086
    all_carry $files || return 0
    {
      echo "carried=$run"
      echo "carried-sha=$sha"
    } >> "$GITHUB_OUTPUT"
    say "### Phone checks carried from ${sha:0:9} (run $run)"
    say "Only these files changed since then, none of which reach the app or the phone checks:"
    printf '%s\n' "$files" | sed 's/^/- /' | while IFS= read -r line; do say "$line"; done
    return 0
  done
  return 0
}

verify() {
  [ -n "${CARRIED:-}" ] && [ -n "${CARRIED_SHA:-}" ] || return 1
  local sha files
  sha="$(check_run "$CARRIED")" || { echo "::error::The carried run $CARRIED no longer passes its checks."; return 1; }
  [ "$sha" = "$CARRIED_SHA" ] || return 1
  files="$(git diff --name-only "$sha" "$HEAD_SHA")" || return 1
  # shellcheck disable=SC2086
  all_carry $files
}

case "${1:-}" in
  pick) pick ;;
  verify) verify ;;
  paths)
    shift
    all_carry "$@" > /dev/null
    ;;
  *)
    echo "usage: ciCarry.sh pick|verify|paths <file>..." >&2
    exit 2
    ;;
esac
