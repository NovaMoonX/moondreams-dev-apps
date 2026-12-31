#!/usr/bin/env bash
# Which parts of the phone checks (mobile-qa.yml) run their flows, and why each part that doesn't is skipped. Run by the
# changes job; writes app, live, release, run-<part> (true, build or false) and not-run to $GITHUB_OUTPUT.
# A part that doesn't run still shows as a passed check (GitHub can't skip one part of a matrix), so its check is named
# "skipped, not run" (Dec 25: main's "passed" Live parts were 4-second skips). A PR that changes Waybi's version is a
# release and runs every part, with no label (Dec 27: 0.1.6's two screens parts passed in 5 seconds as skips).
# A change to the screens flows' test data or shared steps (.maestro/screens/lib) runs every screens flow too (Dec 28:
# new test data folded Your places' Work out of sight, unseen for days).
# The screens runs are shared by measured time over one to ten screens runners (scripts/ciScreensPlan.py), only as many
# as the work needs; the matrix lists screens and screens-2 always and screens-3 to screens-11 when the plan uses them.
# parts is the matrix's list of parts, as JSON.
# Env: EVENT, APP, MORE, TRAIN_LABEL, SCREENS, LIVE, TRACKING, ALL_SCREENS, DARK_SCREENS, LIVE_LABEL, RELEASE, SCREENS_LIB. Tested by scripts/ciPartsTest.sh.
set -euo pipefail
out="${GITHUB_OUTPUT:?}"
case "$EVENT" in
  pull_request) app="${APP:-false}" live="${LIVE:-false}" ;;
  push) app="${APP:-false}" live=false ;;
  *) app=true live=true ;; # the daily run and a by-hand run: core flows and Live with Waybi closed
esac
release=false
[ "$EVENT" = pull_request ] && [ "${RELEASE:-false}" = true ] && { release=true; app=true; live=true; }
echo "app=$app" >> "$out"
echo "live=$live" >> "$out"
echo "release=$release" >> "$out"
all_screens=false
[ "$EVENT" = pull_request ] && { [ "$release" = true ] || [ "${ALL_SCREENS:-false}" = true ] || [ "${SCREENS_LIB:-false}" = true ]; } && all_screens=true
echo "all-screens=$all_screens" >> "$out"
# How many screens runners the screens runs need (scripts/ciScreensPlan.py): 0 when none run. It stops here, failing the
# changes job, when even ten can't finish in the job's limit, so such a PR is split instead of running out of time.
runners=0
if [ "$EVENT" = pull_request ] && { [ "$all_screens" = true ] || [ -n "${SCREENS:-}" ]; }; then
  here="$(cd "$(dirname "$0")" && pwd)"
  runners="$(SCREENS_CHANGED="${SCREENS:-}" ALL_SCREENS="$all_screens" DARK_SCREENS="${DARK_SCREENS:-false}" python3 "$here/ciScreensPlan.py" --count)"
fi
echo "screens-runners=$runners" >> "$out"
list='"core","screens","screens-2"'
for k in 3 4 5 6 7 8 9 10 11; do [ "$runners" -ge "$k" ] && list+=",\"screens-$k\"" && echo "run-screens-$k=true" >> "$out"; done
echo "parts=[$list,\"live\",\"live-doze\",\"power-save\",\"power-save-moved\",\"places\",\"more\",\"loads\"]" >> "$out"
# A merge train's phone parts wait until the checks that need no phone have passed (scripts/ciWaitChecks.sh).
wait_checks=false
[ "$EVENT" = pull_request ] && [ "${TRAIN_LABEL:-false}" = true ] && wait_checks=true
echo "wait-checks=$wait_checks" >> "$out"
not_run=""
skip() { echo "run-$1=false" >> "$out"; not_run+="$1: $2"$'\n'; }
if [ "$EVENT" = push ]; then
  echo "run-core=build" >> "$out"
  skip screens "pushes to main run no flows."
  skip screens-2 "pushes to main run no flows."
  skip live "pushes to main run no flows; Live with Waybi closed runs on main once a day."
  skip live-doze "pushes to main run no flows; Live with Waybi closed runs on main once a day."
  skip power-save "pushes to main run no flows."
  skip power-save-moved "pushes to main run no flows."
  skip places "pushes to main run no flows."
  skip more "pushes to main run no flows."
  skip loads "pushes to main run no flows."
else
  echo "run-core=true" >> "$out"
  # How long each tab takes to show, a fresh phone against a used one (scripts/ciLoadTime.sh), wherever core runs its
  # flows, on its own runner: its two passes add 4 to 5 minutes, and core is already near its 40 (Dec 31).
  echo "run-loads=true" >> "$out"
  if [ "$runners" -ge 1 ]; then
    echo "run-screens=true" >> "$out"
    if [ "$runners" -ge 2 ]; then echo "run-screens-2=true" >> "$out"; else skip screens-2 "the screens runs fit on one runner."; fi
  elif [ "$EVENT" = pull_request ]; then
    skip screens "this PR changes no screens flow or test data and has no all-screens label."
    skip screens-2 "this PR changes no screens flow or test data and has no all-screens label."
  else
    skip screens "a run on main checks Live, not screens."
    skip screens-2 "a run on main checks Live, not screens."
  fi
  # Live with Waybi closed (scripts/ciLiveClosed.sh), about 50 minutes of flows, and tracking after power saving with
  # the morning after it (scripts/ciPowerSave.sh), about 40, each on its own runner: together they took one live part
  # past its 87 minutes (#2053, Dec 30).
  # Live with Waybi closed itself is in two parts: live (13 minutes closed, renewals, no new fix) and live-doze (Doze).
  if [ "$live" = true ] || [ "${LIVE_LABEL:-false}" = true ]; then
    echo "run-live=true" >> "$out"
    echo "run-live-doze=true" >> "$out"
  else
    skip live "this PR changes no Live code and has no live-closed label."
    skip live-doze "this PR changes no Live code and has no live-closed label."
  fi
  if [ "${TRACKING:-false}" = true ] || { [ "$EVENT" = pull_request ] && [ "$release" = true ]; }; then
    echo "run-power-save=true" >> "$out"
  else
    skip power-save "this PR changes no tracking code and isn't a release."
  fi
  # The morning after power saving with the phone moved 300 m while the mode was on (#2053), on its own runner beside
  # the still case: only on PRs that change tracking. A release keeps the still case, the one seen on a real phone.
  if [ "${TRACKING:-false}" = true ] && [ "$EVENT" = pull_request ]; then
    echo "run-power-save-moved=true" >> "$out"
  else
    skip power-save-moved "this PR changes no tracking code; a release runs the still case only."
  fi
  # More: circles, places, who hears, open in maps, invites and the location asks (more.yaml, location-ask.yaml), on
  # their own runner, since core is near its 40 minutes (Dec 28).
  # Phones are what's short, so only where it matters: a release, a merge train (its merge-train label), a PR that
  # changes what these flows cover, and the daily run on main (the coordinator, Dec 28).
  if [ "$EVENT" = pull_request ] && { [ "$release" = true ] || [ "${TRAIN_LABEL:-false}" = true ] || [ "${MORE:-false}" = true ]; }; then
    echo "run-more=true" >> "$out"
  elif [ "$EVENT" = pull_request ]; then
    skip more "this PR changes no sign-in, circles, places, invites or location asks, isn't a release and isn't a merge train."
  elif [ "$EVENT" = schedule ]; then
    echo "run-more=true" >> "$out"
  else
    skip more "a run on main by hand checks core and Live."
  fi
  # Arriving at places (scripts/ciPlaceArrival.sh, visits-offline.yaml) on its own runner: with tracking after power
  # saving it would take the live part past its limit (Dec 28, about 20 to 30 minutes on top of live's 44).
  if [ "$EVENT" = pull_request ] && { [ "$release" = true ] || [ "${TRACKING:-false}" = true ]; }; then
    echo "run-places=true" >> "$out"
  elif [ "$EVENT" = pull_request ]; then
    skip places "this PR changes no tracking or places code and isn't a release."
  else
    skip places "a run on main checks Live, not arriving at places."
  fi
fi
{ echo "not-run<<EOF"; printf '%s' "$not_run"; echo "EOF"; } >> "$out"
[ "$release" = false ] || echo "This PR changes Waybi's version: every part runs."
[ "$app" = true ] || echo "Nothing in the app changed, so no part runs."
[ -z "$not_run" ] || { echo "Parts skipped, not run:"; printf '%s' "$not_run"; }
