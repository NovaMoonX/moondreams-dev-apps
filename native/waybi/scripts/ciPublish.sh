#!/usr/bin/env bash
# The publish job of .github/workflows/mobile-qa.yml, after the phone checks: puts the run's screenshots on the
# pr-screenshots branch under pr-<n>/flows-<run>/ (never the PR's own branch), and keeps one comment on the PR, "Phone
# checks on an Android emulator", with the result, the step a failure stopped at and every screenshot inline, so a
# screen PR can be judged from the PR page. The run's summary page gets the same. Same branch and raw links as
# pr-wrap-up's publish-screenshots.sh.
# Needs GH_TOKEN, PR, RUN_ID, RUN_URL, HEAD_SHA, GITHUB_REPOSITORY and OUTCOME: success, failure, cancelled, or skipped
# (a step before the flows failed).
# NOT_RUN, if set: one line per part that didn't run, "part: why".
set -uo pipefail
OUT=.qa/ci
SLUG="$GITHUB_REPOSITORY"
MARK='<!-- waybi-phone-checks -->'
BOT='github-actions[bot]'
BOT_MAIL='41898282+github-actions[bot]@users.noreply.github.com'
# A run stopped by a newer push leaves the comment to that push's run, instead of calling the PR failed.
[ "$OUTCOME" = cancelled ] && { echo "Run cancelled; the comment is left as it was."; exit 0; }

shots=()
# Maestro keeps the flows' screenshots in its dated folder under .qa/ci; gather them all, oldest first. Left out: the
# pin check's pictures (checks/), the theme switch's dark picture (review pictures are light only, Dec 22), and the
# map flow's own welcome, sign-in and home, which the smoke flow already shows.
if [ -d "$OUT" ]; then
  while IFS= read -r f; do shots+=("$f"); done < <(find "$OUT" \( -path "$OUT/screens" -o -path "$OUT/checks" \) -prune -o -name '*.png' ! -name '*dark*' ! -path "$OUT/map/*/0[123]-*" -printf '%T@ %p\n' | sort -n | cut -d' ' -f2-)
  # Screens flows' pictures (.maestro/screens): <flow>--<shot>--light.png and --dark.png, in name order.
  while IFS= read -r f; do shots+=("$f"); done < <(find "$OUT/screens" -maxdepth 1 -name '*--*--*.png' 2>/dev/null | sort)
fi

# Commits the screenshots on top of the branch as it is now, and pushes; on a race with another run, starts again
# from the newer tip (no rebase, which a one-commit-deep fetch can't do). Prints the pushed commit.
publish_shots() {
  local root wt dir attempt i
  root="$(git rev-parse --show-toplevel)" || return 1
  dir="pr-$PR/flows-$RUN_ID"
  for attempt in 1 2 3; do
    wt="$(mktemp -d)"
    if git -C "$root" ls-remote --exit-code --heads origin pr-screenshots >/dev/null 2>&1; then
      git -C "$root" fetch -q --depth=1 origin pr-screenshots || return 1
      git -C "$root" worktree add -q --detach "$wt" FETCH_HEAD || return 1
    else
      git -C "$root" worktree add -q --detach "$wt" HEAD || return 1
      git -C "$wt" checkout -q --orphan pr-screenshots && git -C "$wt" rm -rfq . >/dev/null 2>&1
    fi
    mkdir -p "$wt/$dir"
    for i in "${!shots[@]}"; do cp "${shots[$i]}" "$wt/$dir/${names[$i]}"; done
    # --sparse: the publish job checks out only native/waybi/scripts, and a sparse worktree refuses other paths.
    if git -C "$wt" add --sparse "$dir" &&
      git -C "$wt" -c user.name="$BOT" -c user.email="$BOT_MAIL" commit -q -m "Phone check screenshots for PR #$PR (run $RUN_ID)" &&
      git -C "$wt" push -q origin HEAD:refs/heads/pr-screenshots; then
      git -C "$wt" rev-parse HEAD
      git -C "$root" worktree remove --force "$wt" >/dev/null 2>&1
      return 0
    fi
    git -C "$root" worktree remove --force "$wt" >/dev/null 2>&1
    sleep 5
  done
  return 1
}

# Plain file names, so each raw link works as written (Maestro's failure shot has an emoji and spaces in its name).
names=()
for f in "${shots[@]}"; do
  names+=("$(basename "$f" .png | tr -d '\n' | tr -c 'A-Za-z0-9._-' '-' | cut -c1-90).png")
done

imgs=""
screens_table=""
devices_table=""
any_dark=false
if [ ${#shots[@]} -gt 0 ]; then
  if SHA="$(publish_shots | tail -n1)" && [[ "$SHA" =~ ^[0-9a-f]{40}$ ]]; then
    base="https://raw.githubusercontent.com/$SLUG/$SHA/pr-$PR/flows-$RUN_ID"
    for i in "${!shots[@]}"; do
      n="${names[$i]}"
      case "${shots[$i]}" in
        */screens/*--light.png)
          key="${n%--light.png}"
          dark="$key--dark.png"
          darkcell="(no dark picture)"
          for m in "${names[@]}"; do [ "$m" = "$dark" ] && darkcell="<img alt=\"$key dark\" src=\"$base/$dark\" width=\"260\">" && any_dark=true; done
          screens_table+="| \`${key//--/ · }\` | <img alt=\"$key light\" src=\"$base/$n\" width=\"260\"> | $darkcell |"$'\n'
          # The same picture on the Fold 8 folded and unfolded and with three-button navigation (foldables.md).
          devrow=""; anydev=false
          for dev in fold-folded fold-unfolded three-button; do
            cell="(none)"
            for m in "${names[@]}"; do [ "$m" = "$key--$dev.png" ] && cell="<img alt=\"$key $dev\" src=\"$base/$m\" width=\"200\">" && anydev=true; done
            devrow+=" $cell |"
          done
          [ "$anydev" = true ] && devices_table+="| \`${key//--/ · }\` |$devrow"$'\n' ;;
        */screens/*--dark.png|*/screens/*--fold-folded.png|*/screens/*--fold-unfolded.png|*/screens/*--three-button.png) ;;
        *) imgs+="<img alt=\"${n%.png}\" src=\"$base/$n\" width=\"220\"> " ;;
      esac
    done
  else
    imgs="(The screenshots couldn't be saved; they are in the run's files.)"
  fi
fi

case "$OUTCOME" in
  success) head="**Passed.** Every flow in \`.maestro/ci/smoke.yaml\` ran on an Android emulator (API 35, Pixel 7)." ;;
  skipped) head="**Failed before the flows ran:** the build, the emulators or Metro. The run's log says which step." ;;
  *)
    failed="$(grep -m1 -E '^\[Failed\]' "$OUT/maestro.log" 2>/dev/null || true)"
    # The map flow (map-pins.yaml) and Delete account run after the smoke flow, each with its own log.
    [ -z "$failed" ] && failed="$(grep -m1 -E '^\[Failed\]' "$OUT/map.log" 2>/dev/null | sed 's/^/The map flow: /' || true)"
    [ -z "$failed" ] && failed="$(grep -m1 -E '^\[Failed\]' "$OUT/delete-account.log" 2>/dev/null | sed 's/^/Delete account: /' || true)"
    head="**Failed.** ${failed:-The flows didn't finish; the run's log says where it stopped.}" ;;
esac
# A part that didn't run is named here, so its passed check is never read as a pass (Dec 25).
if [ -n "${NOT_RUN:-}" ]; then
  head+="

**Skipped, not run:**
$(printf '%s\n' "$NOT_RUN" | sed '/^$/d; s/^\([^:]*\): /- \1: /')"
fi
body="$MARK
### Phone checks on an Android emulator
$head

Commit \`${HEAD_SHA:0:7}\` · [run and its files]($RUN_URL)

$imgs"
# Each screens runner writes its own failures file (failures.txt, failures-2.txt and so on, one for each).
fails="$(cat "$OUT"/screens/failures*.txt 2>/dev/null || true)"
if [ -n "$fails" ]; then
  body+="

**Screens flows that failed:**
$(printf '%s\n' "$fails" | sed 's/^/- /')"
fi
if [ -n "$screens_table" ] && [ "$any_dark" = true ]; then
  body+="

#### Screens, light and dark
| Screen | Light | Dark |
|---|---|---|
$screens_table"
elif [ -n "$screens_table" ]; then
  # Light only (dark pictures come with the dark-screens label): one column, without the empty dark cells.
  body+="

#### Screens
| Screen | Light |
|---|---|
$(printf '%s' "$screens_table" | sed 's/ | (no dark picture) |$/ |/')
"
fi
if [ -n "$devices_table" ]; then
  body+="

#### Screens on a Galaxy Fold 8 and with three-button navigation
Nothing should sit under Android's buttons or be cut off at either edge (docs/conventions/foldables.md).

| Screen | Fold 8 folded | Fold 8 unfolded | Three-button navigation |
|---|---|---|---|
$devices_table"
fi
# How long the tabs took to show (scripts/ciLoadTime.sh), and each screen the screens flows opened (light runs).
if [ -s "$OUT/load-times.md" ]; then
  body+="

#### How long each tab takes to show
From the tap to the second frame drawn after it, on the emulator's development build (slower than a real phone's).

$(cat "$OUT/load-times.md")"
fi
screen_loads="$(cat "$OUT"/screens/load-lines-*.txt 2>/dev/null | python3 scripts/ciLoadTimes.py table /dev/stdin || true)"
if [ -n "$screen_loads" ]; then
  body+="

#### How long the screens took to show in the screens flows
$screen_loads"
fi
# A tap that did nothing the first time (the flow took a second-tap-<where> picture, then tapped again): could be the
# emulator, could be a bug people would see, so it is always listed.
second_taps="$(find "$OUT" -name '*second-tap-*.png' 2>/dev/null | sed 's|.*second-tap-||; s|--.*||; s|\.png$||' | sort -u | paste -sd, - | sed 's/,/, /g')"
if [ -n "$second_taps" ]; then
  body+="

**Taps that needed a second try:** $second_taps. The first tap did nothing for 8 seconds; the second worked. This may be the emulator or a bug people would see, so it is checked on a phone."
fi

# The run's own summary page always gets the same result and screenshots: it needs no API call, so it still shows
# them when the repo's hourly API allowance is used up (it was, on #1709's first green run).
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '%s\n' "$body" >> "$GITHUB_STEP_SUMMARY"

# Retries only what waiting can fix: a secondary rate limit or GitHub's own error. The hourly allowance resets well
# after this job ends, and a 404 or 422 never gets better, so those stop at once.
api() {
  local out attempt
  for attempt in 1 2 3; do
    if out="$(gh api "$@" 2>&1)"; then printf '%s' "$out"; return 0; fi
    echo "GitHub API call failed (try $attempt): ${out:0:200}" >&2
    grep -qiE 'secondary rate limit|HTTP 5[0-9][0-9]|50[0-9] |Bad Gateway|Service Unavailable' <<<"$out" || return 1
    sleep $((attempt * 15))
  done
  return 1
}
# Only this workflow's own comment, on any page of the PR's comments.
existing="$(api --paginate "repos/$SLUG/issues/$PR/comments?per_page=100" --jq ".[] | select(.user.login == \"$BOT\" and (.body | startswith(\"$MARK\"))) | .id" | head -n1)" ||
  { echo "::warning::Couldn't read the PR's comments, so the comment wasn't updated; the run's summary page has the result and screenshots."; exit 0; }
if [[ "$existing" =~ ^[0-9]+$ ]]; then
  api -X PATCH "repos/$SLUG/issues/comments/$existing" -f body="$body" >/dev/null || exit 1
else
  api -X POST "repos/$SLUG/issues/$PR/comments" -f body="$body" >/dev/null || exit 1
fi
echo "Comment updated on #$PR."
