#!/usr/bin/env bash
# After the phone checks (.github/workflows/mobile-qa.yml): puts the run's screenshots on the pr-screenshots branch
# under pr-<n>/flows-<run>/ (never the PR's own branch), and keeps one comment on the PR, "Phone checks on an Android
# emulator", with the result, the step a failure stopped at and every screenshot inline, so a screen PR can be judged
# from the PR page without downloading the run's files. Same branch and raw links as pr-wrap-up's publish-screenshots.sh.
# Needs GH_TOKEN, PR, RUN_ID, RUN_URL, OUTCOME (success or failure) and GITHUB_REPOSITORY.
set -uo pipefail
OUT=.qa/ci
SLUG="$GITHUB_REPOSITORY"
MARK='<!-- waybi-phone-checks -->'
# A run stopped by a newer push leaves the comment to that push's run, instead of calling the PR failed.
[ "$OUTCOME" = cancelled ] && { echo "Run cancelled; the comment is left as it was."; exit 0; }
shopt -s nullglob
shots=()
# Maestro keeps the flows' screenshots in its dated folder under .qa/ci; gather them all, oldest first.
while IFS= read -r f; do shots+=("$f"); done < <(find "$OUT" -name '*.png' -printf '%T@ %p\n' | sort -n | cut -d' ' -f2-)

imgs=""
if [ ${#shots[@]} -gt 0 ]; then
  ROOT="$(git rev-parse --show-toplevel)"
  WT="$(mktemp -d)"
  git -C "$ROOT" config user.name "github-actions[bot]"
  git -C "$ROOT" config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  if git -C "$ROOT" ls-remote --exit-code --heads origin pr-screenshots >/dev/null 2>&1; then
    git -C "$ROOT" fetch -q --depth=1 origin pr-screenshots
    git -C "$ROOT" worktree add -q --detach "$WT" FETCH_HEAD
  else
    git -C "$ROOT" worktree add -q --detach "$WT" HEAD
    git -C "$WT" checkout -q --orphan pr-screenshots
    git -C "$WT" rm -rfq . >/dev/null 2>&1 || true
  fi
  dir="pr-$PR/flows-$RUN_ID"
  mkdir -p "$WT/$dir"
  # Plain file names, so each raw link works as written (Maestro's failure shot has an emoji and spaces in its name).
  names=()
  for f in "${shots[@]}"; do
    n="$(basename "$f" .png | tr -d '\n' | tr -c 'A-Za-z0-9._-' '-' | cut -c1-40).png"
    cp "$f" "$WT/$dir/$n"; names+=("$n")
  done
  git -C "$WT" add "$dir"
  git -C "$WT" -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -q -m "Phone check screenshots for PR #$PR (run $RUN_ID)"
  pushed=0
  for attempt in 1 2 3; do
    git -C "$WT" push -q origin HEAD:refs/heads/pr-screenshots && { pushed=1; break; }
    git -C "$WT" fetch -q --depth=1 origin pr-screenshots && git -C "$WT" rebase -q FETCH_HEAD
  done
  if [ "$pushed" = 1 ]; then
    SHA="$(git -C "$WT" rev-parse HEAD)"
    for n in "${names[@]}"; do
      imgs+="<img alt=\"${n%.png}\" src=\"https://raw.githubusercontent.com/$SLUG/$SHA/$dir/$n\" width=\"220\"> "
    done
  else
    imgs="(The screenshots couldn't be saved; they are in the run's files.)"
  fi
fi

if [ "$OUTCOME" = success ]; then
  head="**Passed.** Every flow in \`.maestro/ci/smoke.yaml\` ran on an Android emulator (API 35, Pixel 7)."
else
  failed="$(grep -m1 -E '^\[Failed\]' "$OUT/maestro.log" 2>/dev/null || true)"
  head="**Failed.** ${failed:-The flows didn't finish; the run's log says where it stopped.}"
fi
body="$MARK
### Phone checks on an Android emulator
$head

Commit \`${HEAD_SHA:0:7}\` · [run and its files]($RUN_URL)

$imgs"

# The run's own summary page always gets the same result and screenshots: it needs no API call, so it still shows them
# when the repo's hourly API allowance is used up (it was, on #1709's first green run).
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '%s\n' "$body" >> "$GITHUB_STEP_SUMMARY"

# GitHub's API can answer "rate limit exceeded" on a busy repo: try each call a few times, and never take its error
# text for a comment id (run 10 did, and reported a comment it never wrote).
api() {
  local out
  for attempt in 1 2 3 4; do
    if out="$(gh api "$@" 2>&1)"; then printf '%s' "$out"; return 0; fi
    echo "GitHub API call failed (try $attempt): ${out:0:200}" >&2
    sleep $((attempt * 20))
  done
  return 1
}
existing="$(api "repos/$SLUG/issues/$PR/comments?per_page=100" --jq "[.[] | select(.body | startswith(\"$MARK\"))][0].id // empty")" || { echo "::warning::GitHub's API allowance is used up, so the PR comment wasn't updated; the run's summary page has the result and screenshots."; exit 0; }
if [[ "$existing" =~ ^[0-9]+$ ]]; then
  api -X PATCH "repos/$SLUG/issues/comments/$existing" -f body="$body" >/dev/null || exit 1
else
  api -X POST "repos/$SLUG/issues/$PR/comments" -f body="$body" >/dev/null || exit 1
fi
echo "Comment updated on #$PR."
