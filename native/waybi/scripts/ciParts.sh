#!/usr/bin/env bash
# Which parts of the phone checks (mobile-qa.yml) run their flows, and why each part that doesn't is skipped. Run by the
# changes job; writes app, live, release, run-<part> (true, build or false) and not-run to $GITHUB_OUTPUT.
# A part that doesn't run still shows as a passed check (GitHub can't skip one part of a matrix), so its check is named
# "skipped, not run" (Dec 25: main's "passed" Live parts were 4-second skips). A PR that changes Waybi's version is a
# release and runs every part, with no label (Dec 27: 0.1.6's two screens parts passed in 5 seconds as skips).
# A change to the screens flows' test data or shared steps (.maestro/screens/lib) runs every screens flow too (Dec 28:
# new test data folded Your places' Work out of sight, unseen for days).
# When every screen runs, a third screens runner, screens-3, shares the light pass (scripts/ciShare.sh); otherwise it
# isn't in the matrix at all, so ordinary PRs keep two screens runners (about three phone machines run at once).
# parts is the matrix's list of parts, as JSON.
# Env: EVENT, APP, MORE, TRAIN_LABEL, SCREENS, LIVE, TRACKING, ALL_SCREENS, LIVE_LABEL, RELEASE, SCREENS_LIB. Tested by scripts/ciPartsTest.sh.
set -euo pipefail
out="${GITHUB_OUTPUT:?}"
case "$EVENT" in
  pull_request) app="${APP:-false}" live="${LIVE:-false}" ;;
  push) app="${APP:-false}" live=false ;;
  *) app=true live=true ;; # a by-hand run (and a scheduled one, if added): core flows and Live with Waybi closed
esac
release=false
[ "$EVENT" = pull_request ] && [ "${RELEASE:-false}" = true ] && { release=true; app=true; live=true; }
echo "app=$app" >> "$out"
echo "live=$live" >> "$out"
echo "release=$release" >> "$out"
all_screens=false
[ "$EVENT" = pull_request ] && { [ "$release" = true ] || [ "${ALL_SCREENS:-false}" = true ] || [ "${SCREENS_LIB:-false}" = true ]; } && all_screens=true
# Throwaway (one-off draft #1975, never merged): its added flow parts must not turn on every screen.
[ -f "$(dirname "$0")/../.ci-only" ] && all_screens=false
echo "all-screens=$all_screens" >> "$out"
# Spread: five or more changed screens flows. Each changed screen also runs on four phones (two Fold 8 screens, three
# buttons, the OnePlus 12), so two runners each taking two of those passed the 70-minute limit (Dec 28: #1926 alone
# took 63 minutes, and the next group's 13 changed screens came to about 80). Then four screens runners each take one
# phone and a quarter of the light pass.
changed=0
[ -n "${SCREENS:-}" ] && changed=$(printf '%s\n' $SCREENS | sed -E 's#.*/##; s#(\.after-theme)?\.yaml$##' | sort -u | grep -c .)
spread=false
[ "$EVENT" = pull_request ] && [ "$changed" -ge 5 ] && spread=true
# With every screen on (all-screens) and any changed flow, each runner already has a third of the light pass, so two
# phones of changed flows on top come too close to 70 minutes (Dec 28, #1979: four changed flows): spread then too.
[ "$EVENT" = pull_request ] && [ "$all_screens" = true ] && [ "$changed" -ge 1 ] && spread=true
echo "spread-screens=$spread" >> "$out"
if [ "$spread" = true ]; then
  echo 'parts=["core","screens","screens-2","screens-3","screens-4","live","places","more"]' >> "$out"
  echo "run-screens-3=true" >> "$out"; echo "run-screens-4=true" >> "$out"
elif [ "$all_screens" = true ]; then
  echo 'parts=["core","screens","screens-2","screens-3","live","places","more"]' >> "$out"
  echo "run-screens-3=true" >> "$out"
else
  echo 'parts=["core","screens","screens-2","live","places","more"]' >> "$out"
fi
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
  skip live "pushes to main run no flows; Live with Waybi closed runs on main by hand."
  skip places "pushes to main run no flows."
  skip more "pushes to main run no flows."
elif [ -f "$(dirname "$0")/../.ci-only" ]; then
  # Throwaway (one-off draft, never merged): only the screens parts, for the flows .ci-only names.
  skip core "one-off run of the alerts pictures only."
  only="$(sed -n 2p "$(dirname "$0")/../.ci-only")"
  echo "run-screens=true" >> "$out"
  if [[ "$only" == *three-button* || "$only" == *oneplus* ]]; then echo "run-screens-2=true" >> "$out"; else skip screens-2 "one-off run: no phone size of its own."; fi
  skip live "one-off run of the alerts pictures only."
  skip places "one-off run of the alerts pictures only."
  skip more "one-off run of the alerts pictures only."
else
  echo "run-core=true" >> "$out"
  if [ "$EVENT" = pull_request ] && { [ "$all_screens" = true ] || [ -n "${SCREENS:-}" ]; }; then
    echo "run-screens=true" >> "$out"; echo "run-screens-2=true" >> "$out"
  elif [ "$EVENT" = pull_request ]; then
    skip screens "this PR changes no screens flow or test data and has no all-screens label."
    skip screens-2 "this PR changes no screens flow or test data and has no all-screens label."
  else
    skip screens "a run on main checks Live, not screens."
    skip screens-2 "a run on main checks Live, not screens."
  fi
  if [ "$live" = true ] || [ "${TRACKING:-false}" = true ] || [ "${LIVE_LABEL:-false}" = true ]; then
    echo "run-live=true" >> "$out"
  else
    skip live "this PR changes no Live or tracking code and has no live-closed label."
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
