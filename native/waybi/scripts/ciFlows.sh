#!/usr/bin/env bash
# Runs inside the Android emulator step of .github/workflows/mobile-qa.yml: installs the development build, points it
# at Metro, and runs the Maestro smoke flow. Screenshots and the log land in .qa/ci/ for the run's artifact.
# The app reaches the Firebase emulators at 10.0.2.2 (the runner) by itself (src/lib/firebase/emulators.ts).
set -euo pipefail
OUT=.qa/ci
mkdir -p "$OUT"
adb wait-for-device
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8081 tcp:8081
# The database emulator tells each client it lives at 127.0.0.1:9000, and the Firebase SDK reconnects there after an
# idle disconnect. On the phone that address is the phone itself, so the tracking service's writes hung forever
# once its first connection went idle (live-closed, Dec 24). Forwarding the phone's own port 9000 to the emulator
# makes that address work too. Test setup only: real servers give a real address.
adb reverse tcp:9000 tcp:9000
# Flows about having no signal cut the phone off from the test servers at the network (scripts/ciNetCut.sh); the
# helper serves their requests, and the network is always back after each flow and when this script ends.
source scripts/ciNetCut.sh
net_helper
trap 'net_restore >/dev/null 2>&1 || true; kill "${NET_HELPER_PID:-0}" 2>/dev/null || true' EXIT
# A busy emulator just after boot can show "Pixel Launcher isn't responding" over everything (run 10 of #1652). Hide
# Android's crash and not-responding dialogs, and give the launcher a moment to settle before the first flow.
adb shell settings put global hide_error_dialogs 1 || true
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1 || true
sleep 15
# The job runs in parts, each on its own runner (mobile-qa.yml): core (the smoke flow, Delete account and the map),
# screens (the screens flows and the device passes) and live (Live with Waybi closed). One long run on one runner was
# stopped by GitHub at about 55 minutes, twice (#1780), likely for using the runner's CPU and disk for that long.
# PART=all, or none set, runs everything here, as before.
PART=${PART:-all}
runs() { [ "$PART" = all ] || [ "$PART" = "$1" ]; }
OUT_ABS="$(pwd)/$OUT"
# Whenever a flow fails: the phone's log, its last screen, and whether Waybi itself closed (scripts/ciPhoneLog.sh).
source scripts/ciPhoneLog.sh
# In core and screens, the runner's and the phone's CPU every 5 seconds, printed around each failed flow and crash
# (scripts/ciCpuSampler.sh). It only explains; it never fails a part or excuses a crash.
source scripts/ciCpuSampler.sh
# Every part holds what it ran to what it was given to run (scripts/ciPlanned.sh, at the end).
source scripts/ciPlanned.sh
cpu_sampler_start
trap 'cpu_sampler_stop; net_restore >/dev/null 2>&1 || true; kill "${NET_HELPER_PID:-0}" 2>/dev/null || true' EXIT
# Every flow stops by itself before the job's time limit, so a flow that hangs names itself, and the log and pictures
# are still saved by the steps after this one (#1854 and #1856 hit the job limit three times on Dec 24 with nothing
# kept). One flow gets at most FLOW_MAX_MINUTES, and never past 6 minutes before the job's limit (LIMIT_MINUTES counted
# from STARTED, both set in mobile-qa.yml), which leaves time to save the log and pictures.
FLOW_MAX_MINUTES=${FLOW_MAX_MINUTES:-20}
DEADLINE=$(( ${STARTED:-$(date +%s)} + (${LIMIT_MINUTES:-40} - 6) * 60 ))
# The dev build loads the app from Metro on the runner (10.0.2.2:8081 from the emulator), so before each flow: the
# phone's airplane mode is off and Metro answers. Dec 28 (#1962's live run): visits-offline.yaml stopped with airplane
# mode still on, and the next flow's fresh start showed "There was a problem loading the project", read as a Waybi
# failure. Airplane mode left on is put right; Metro not answering is named as Metro.
# Fd 3 is the job's own log: flows' output often goes to their maestro.log, and a Metro error must show in the job.
exec 3>&1
# shellcheck source=ciMetroReady.sh
source scripts/ciMetroReady.sh
# mtest <name> <maestro test arguments...>: maestro test with that limit. Exit 124 means the flow was stopped, 125 that it
# never started (no time left).
mtest() {
  local name=$1 left limit rc
  shift
  left=$(( DEADLINE - $(date +%s) ))
  limit=$(( FLOW_MAX_MINUTES * 60 ))
  [ "$left" -lt "$limit" ] && limit=$left
  # Not started is its own outcome (125): the flow goes on the "didn't run" list and gets no "failed" line and no
  # picture, which two lanes read as a failure of the flow itself on Dec 28. The run still fails (report_not_run).
  if [ "$limit" -lt 60 ]; then
    echo "$name didn't run: less than a minute was left before the job's time limit."
    echo "$name" >> "$OUT_ABS/didnt-run.txt"
    return 125
  fi
  metro_ready "$name" || return 1
  rc=0
  local since; since="$(phone_clock)"
  flow_started "$name"
  timeout -k 20 "$limit" maestro test "$@" || rc=$?
  # A fresh start that couldn't load the app is Metro's failure, not Waybi's: say so, with what Metro last logged.
  if [ "$rc" -ne 0 ] && adb shell uiautomator dump /sdcard/metro-check.xml >/dev/null 2>&1 &&
    adb exec-out cat /sdcard/metro-check.xml 2>/dev/null | grep "There was a problem loading the project" > /dev/null; then
    echo >&3 "::error::$name couldn't load Waybi from Metro (\"There was a problem loading the project\"): a Metro or network failure on the runner, not a Waybi one. Airplane mode: $(adb shell settings get global airplane_mode_on 2>/dev/null | tr -d '\r'); Metro: $(curl -s --max-time 5 http://127.0.0.1:8081/status || echo 'not answering')."
    tail -n 30 "${RUNNER_TEMP:-/tmp}/metro.log" >&3 2>/dev/null || true
  fi
  # Network back for the next flow, however this one ended (scripts/ciNetCut.sh).
  if [ "$(net_state 2>/dev/null)" = cut ]; then echo "Network: $name left the phone cut off; restoring it."; net_restore || true; fi
  if [ "$rc" -eq 124 ] || [ "$rc" -eq 137 ]; then
    echo "::error::$name was still running after $(( limit / 60 )) minutes and was stopped. Its log and a picture of the screen are in the run's files."
    adb exec-out screencap -p > "$OUT_ABS/stopped-$(echo "$name" | tr -c 'A-Za-z0-9-' '-').png" 2>/dev/null || true
    rc=124
  fi
  [ "$rc" -eq 0 ] || phone_evidence "$name" "$since"
  return "$rc"
}
cd .maestro/ci
status=0
# A crash on the phone, whatever its flow: Java exceptions with their first lines (a MapLibre
# ConcurrentModificationException in onMapReady, say) and native crashes, which the flows' own logs never show.
# Since #1779's renderer switch a cold start has sometimes left Waybi closed with nothing in the app's log.
crash_log() {
  echo "::group::$1: crashes on the phone"
  adb logcat -d -b crash 2>/dev/null | tail -n 80 || true
  adb logcat -d | grep -E -A12 "FATAL EXCEPTION|Fatal signal|ANR in dev.moondreams.waybi" | tail -n 80 || true
  # Android closing Waybi without a crash (low memory, a restart, a freeze) leaves only these lines.
  adb logcat -d -b events 2>/dev/null | grep -E "am_(crash|kill|proc_died|anr|low_memory).*|wm_(finish_activity|task_to_back|on_destroy_called)" | grep -E "moondreams|low_memory" | tail -n 30 || true
  adb logcat -d 2>/dev/null | grep -iE "lowmemorykiller|lmkd|Killing [0-9]+:dev.moondreams|dev.moondreams.waybi.* (has died|exited)|Force finishing activity" | tail -n 30 || true
  echo "::endgroup::"
}
if runs core; then
mtest "The smoke flow" smoke.yaml --format junit --output "../../$OUT/report.xml" --test-output-dir "../../$OUT" > "../../$OUT/maestro.log" 2>&1 || status=$?
# The screen and the app's log at the moment the smoke flow stopped, before the flows below change both (on Dec 24 the
# only screen printed was the map flow's, which read as Waybi leaving the keyboard check for the map).
[ "$status" -eq 125 ] && status=1 && smoke_unstarted=1
if [ "$status" -ne 0 ] && [ -z "${smoke_unstarted:-}" ]; then
  adb exec-out screencap -p > "../../$OUT/smoke-stopped.png" || true
  echo "::group::Smoke: on screen when it stopped"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/ui.xml | grep -o 'text="[^"]*"\|content-desc="[^"]*"' | grep -v '=""' | head -60
  echo "::endgroup::"
  echo "::group::Smoke: the app's log when it stopped"
  adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|ReactNative|DevLauncher|expo" | tail -n 120
  echo "::endgroup::"
fi
# Delete account end to end, cold start included (#1660), on its own phone account and in its own run, after the smoke
# flow so the shared test person is untouched.
mkdir -p "../../$OUT/delete-account"
rc=0; mtest "Delete account" delete-account.yaml --test-output-dir "../../$OUT/delete-account" > "../../$OUT/delete-account.log" 2>&1 || rc=$?
if [ "$rc" -eq 125 ]; then
  status=1
elif [ "$rc" -ne 0 ]; then
  status=1
  echo "::error::Delete account's flow failed (log: delete-account.log)."
  # What was on screen and what the app said, since the step names only the line it stopped at.
  echo "::group::Delete account: on screen when it stopped"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/ui.xml | grep -o 'text="[^"]*"\|content-desc="[^"]*"' | grep -v '=""' | head -60
  echo "::endgroup::"
  echo "::group::Delete account: the server functions' log"
  grep -iE "deletion|Deletion" "${RUNNER_TEMP:-/tmp}/emulators.log" 2>/dev/null | tail -n 40
  echo "::endgroup::"
  echo "::group::Delete account: the app's log"
  adb logcat -d | grep -E "ReactNativeJS" | tail -n 60
  echo "::endgroup::"
  crash_log "Delete account"
fi
# The map, the theme switch and the pin check (.maestro/ci/map-pins.yaml), on a fresh install after the smoke flow.
# On Android MapLibre draws pins into the map, so the check compares the map area with Robin Map's spot (pins-on) and
# without it (pins-off): too few changed pixels means no pin was drawn, a bug people would see (Dec 22, CI's run of
# #1653's map drew no pins at all). The map area is the screen above the people sheet, rows 140 to 1120 on the
# 1080 x 2400 emulator; the threshold of 400 pixels is well under one pin and well over the map's own noise.
mkdir -p "../../$OUT/map"
rc=0; mtest "The map flow" map-pins.yaml --test-output-dir "../../$OUT/map" > "../../$OUT/map.log" 2>&1 || rc=$?
if [ "$rc" -eq 125 ]; then
  status=1
elif [ "$rc" -ne 0 ]; then
  status=1
  echo "::error::The map flow failed (log: map.log)."
  crash_log "Map"
  echo "::group::Map: on screen when it stopped"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/ui.xml | grep -o 'text="[^"]*"\|content-desc="[^"]*"' | grep -v '=""' | head -60
  echo "::endgroup::"
else
  # Maestro writes a flow's pictures into --test-output-dir or beside the flow, depending on the version; look in both.
  on_shot="$(find "../../$OUT/map" . -maxdepth 4 -name 'pins-on.png' 2>/dev/null | head -1 || true)"
  off_shot="$(find "../../$OUT/map" . -maxdepth 4 -name 'pins-off.png' 2>/dev/null | head -1 || true)"
  # GitHub's Ubuntu 24.04 machines don't come with ImageMagick.
  command -v compare >/dev/null || sudo apt-get install -y -qq imagemagick >/dev/null 2>&1 || true
  if [ -z "$on_shot" ] || [ -z "$off_shot" ] || ! command -v compare >/dev/null; then
    status=1
    echo "::error::The pin check couldn't run: pins-on ${on_shot:-missing}, pins-off ${off_shot:-missing}, compare $(command -v compare || echo missing)."
  else
    # compare exits 1 when the pictures differ, which is the pass here; the script runs with set -e and pipefail.
    changed=$(compare -metric AE -fuzz 8% <(convert "$on_shot" -crop 1080x980+0+140 +repage png:-) \
      <(convert "$off_shot" -crop 1080x980+0+140 +repage png:-) null: 2>&1 | cut -d' ' -f1 || true)
    echo "Pin check: ${changed:-?} pixels of the map changed when Robin Map's spot was taken away."
    if ! [ "${changed%%.*}" -ge 400 ] 2>/dev/null; then
      status=1
      echo "::error::The map drew no pin for Robin Map: the map looked the same with and without the spot (a bug people would see)."
    fi
  fi
  # The pin check's pictures are for the check, not for review.
  mkdir -p "../../$OUT/checks"; mv "$on_shot" "$off_shot" "../../$OUT/checks/" 2>/dev/null || true
fi
fi
cd ../..
if runs core; then
# The whole log goes in the job output too, since the run's artifact can be slow to reach.
echo "::group::Maestro log"; cat "$OUT/maestro.log"; echo "::endgroup::"
echo "::group::Delete account log"; cat "$OUT/delete-account.log" 2>/dev/null; echo "::endgroup::"
echo "::group::Map log"; cat "$OUT/map.log" 2>/dev/null; echo "::endgroup::"
# One line per step, in order and nested flows included, so a failure names the exact step it stopped at.
for f in $(find "$OUT" -maxdepth 3 -name "commands*.json" 2>/dev/null); do
  echo "::group::Steps in $f"
  jq -r '.. | objects | select(has("command") and has("metadata")) | "\(.metadata.status // "-")\t\(.command | keys[0])\t\(.command | tostring | .[0:160])"' "$f" 2>/dev/null | tail -n 80 || true
  echo "::endgroup::"
done
# Each takeScreenshot lands beside the flow; gather them for the artifact.
find .maestro -name '*.png' -exec mv {} "$OUT/" \; 2>/dev/null || true
adb exec-out screencap -p > "$OUT/last-screen.png" || true
if [ "$status" -ne 0 ]; then
  set +e
  # What was on screen and what the app said, in the job output, since a failed step names only the line it stopped at.
  # After every flow below the smoke flow: not the screen any one of them stopped on.
  echo "::group::On screen after the last flow"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/ui.xml | grep -o 'text="[^"]*"\|content-desc="[^"]*"' | grep -v '=""' | head -60
  echo "::endgroup::"
  echo "::group::The app's log"
  adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|ReactNative|DevLauncher|expo" | tail -n 120
  echo "::endgroup::"
  crash_log "Smoke"
  echo "::group::Metro"
  tail -n 80 "${RUNNER_TEMP:-/tmp}/metro.log" 2>/dev/null
  echo "::endgroup::"
fi
fi
set +e
# How long opening Waybi takes, when a PR changes what stands between the tap and the first screen (mobile-qa.yml).
if runs core && [ "${OPEN_TIME:-false}" = true ]; then
  source scripts/ciOpenTime.sh
  echo "::group::How long opening Waybi takes"; open_time; rc=$?; echo "::endgroup::"
  [ "$rc" -eq 0 ] || status=1
fi
# How long each tab takes to show, opened and gone back to, a fresh phone against a used one (scripts/ciLoadTime.sh), in
# its own part beside core on every PR that runs core's flows.
if runs loads; then
  source scripts/ciLoadTime.sh
  echo "::group::How long each tab takes to show"; load_time; rc=$?; echo "::endgroup::"
  [ "$rc" -eq 0 ] || status=1
fi
# Screens in light and dark (.maestro/screens/, README there): each flow a PR adds or changes there, or every one with
# the all-screens label, runs once with the phone light and once dark. Each starts from a fresh install
# with the made-up data (lib/start.yaml), so one screen's flow failing doesn't stop the next. Its screenshots go to .qa/ci/screens as
# <flow>--<screenshot>--light.png and --dark.png, which the PR comment shows side by side.
screens=()
if [ "${ALL_SCREENS:-false}" = true ]; then
  for f in .maestro/screens/*.yaml; do
    case "$f" in *.after-theme.yaml) continue ;; esac
    [ -e "$f" ] && screens+=("$(basename "$f" .yaml)")
  done
else
  for f in ${SCREENS_CHANGED:-}; do
    case "$f" in
      # A change to a flow's after-theme check runs its flow.
      */.maestro/screens/*.after-theme.yaml) n="$(basename "$f" .after-theme.yaml)"; [ -e ".maestro/screens/$n.yaml" ] && screens+=("$n") ;;
      */.maestro/screens/*.yaml) [ -e ".maestro/screens/$(basename "$f")" ] && screens+=("$(basename "$f" .yaml)") ;;
    esac
  done
fi
# The screens runs are shared over one to ten screens runners (scripts/ciScreensPlan.py, below); a part with none runs none.
# Any screens-<n>: listing 2 to 6 here left screens-7 and screens-8 running no flows and passing on #2022's run of Dec 30
# (52687184154), when the plan had given them 37 runs (ciScreensPlanTest checks every part the plan can name).
case "$PART" in all|screens|screens-[1-9]|screens-[1-9][0-9]) ;; *) screens=() ;; esac
# Each screens runner writes its own failures file, since the runners' files land in one folder on the PR.
FAILS_NAME=failures.txt; case "$PART" in screens-[1-9]|screens-[1-9][0-9]) FAILS_NAME="failures-${PART#screens-}.txt" ;; esac
# The same flow named twice (its file and its after-theme file both changed) runs once.
if [ ${#screens[@]} -gt 0 ]; then
  mapfile -t screens < <(printf '%s\n' "${screens[@]}" | sort -u)
fi
# Free memory and disk, printed before each screens flow, so a runner that drops late in the job shows the trend up to
# the moment it stopped (#1882, Dec 25: two screens runs lost their runner with no log).
resources() { echo "Runner: $(free -m | awk '/^Mem:/{print $7" MB of "$2" MB free"}'), disk $(df -h / | awk 'NR==2{print $4" free"}')."; }
# Fails when a map control isn't fully on screen: "Center on me" was pushed past the right edge on the owner's OnePlus 12
# at her larger text (Dec 25, 0.1.4's release PR), and no flow caught it because the button was still in the app's
# tree. Reads the control's bounds and the screen's size from Android, not from the app.
map_controls_on_screen() {
  local dev=$1 size w h xml bounds ok=0 x1 y1 x2 y2 control
  size=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1)
  w=${size%x*}; h=${size#*x}
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  xml=$(adb exec-out cat /sdcard/ui.xml)
  for control in "Center on me"; do
    bounds=$(grep -oE "content-desc=\"$control\"[^>]*bounds=\"\[[0-9-]+,[0-9-]+\]\[[0-9-]+,[0-9-]+\]\"" <<< "$xml" |
      grep -oE '\[[0-9-]+,[0-9-]+\]\[[0-9-]+,[0-9-]+\]' | tail -1)
    if [ -z "$bounds" ]; then
      echo "::error::\"$control\" wasn't on the map screen on $dev."
      echo "**$control** wasn't on the map screen on $dev." >> "$OUT/screens/$FAILS_NAME"
      ok=1; continue
    fi
    read -r x1 y1 x2 y2 <<< "$(tr -c '0-9-' ' ' <<< "$bounds")"
    # The button is round, so Android clipping it at an edge shows as narrower than tall (on the OnePlus 12 only a
    # sliver was left). Inside the screen and about as wide as tall means fully on screen.
    if [ "$x1" -lt 0 ] || [ "$y1" -lt 0 ] || [ "$x2" -gt "$w" ] || [ "$y2" -gt "$h" ] || [ $((x2 - x1)) -lt $((y2 - y1 - 4)) ]; then
      echo "::error::\"$control\" is cut off on $dev: $bounds on a ${w}x${h} screen."
      echo "**$control** is cut off on $dev ($bounds on a ${w}x${h} screen)." >> "$OUT/screens/$FAILS_NAME"
      ok=1
    else
      echo "\"$control\" fully on screen on $dev: $bounds on a ${w}x${h} screen."
    fi
  done
  return "$ok"
}
# What's on screen, as text, for the job output: a failed step names only the line it stopped at.
# Fails when a tab label's bottom edge is below the top of Android's own navigation bar (three buttons or the gesture
# bar), read from the window manager rather than from the app, so a wrong inset in the app can't pass it (owner, Dec 24:
# Map and Sharing cut off on her OnePlus 12 though CI's pictures looked right).
tab_labels_clear() {
  local dev=$1 navtop xml label bottom ok=0
  navtop=$(adb shell dumpsys window | grep -m1 -oE 'type=navigationBars frame=\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' |
    sed -E 's/.*frame=\[[0-9]+,([0-9]+)\].*/\1/')
  if [ -z "$navtop" ]; then
    echo "::error::Couldn't read where Android's navigation bar starts on $dev, so the tab labels weren't checked."
    echo "The tab labels couldn't be checked against Android's buttons on $dev." >> "$OUT/screens/$FAILS_NAME"
    return 1
  fi
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  xml=$(adb exec-out cat /sdcard/ui.xml)
  for label in Map Places History Sharing; do
    bottom=$(grep -oE "text=\"$label\"[^>]*package=\"dev\.moondreams\.waybi\"[^>]*bounds=\"\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]\"" <<< "$xml" |
      sed -E 's/.*\]\[[0-9]+,([0-9]+)\]"$/\1/' | sort -n | tail -1)
    if [ -z "$bottom" ] && { [ "$label" = Places ] || [ "$label" = History ]; }; then
      continue # A tab that isn't shown yet (History, Dec 24) has no label to check.
    elif [ -z "$bottom" ]; then
      echo "::error::The $label tab label wasn't on screen on $dev."
      echo "The **$label** tab label wasn't on screen on $dev." >> "$OUT/screens/$FAILS_NAME"
      ok=1
    elif [ "$bottom" -gt "$navtop" ]; then
      echo "::error::The $label tab label ends at y=$bottom, under Android's navigation bar (from y=$navtop) on $dev."
      echo "The **$label** tab label is under Android's buttons on $dev ($((bottom - navtop)) px)." >> "$OUT/screens/$FAILS_NAME"
      ok=1
    else
      echo "$label tab label clear of Android's bar on $dev: ends at y=$bottom, bar from y=$navtop."
    fi
  done
  return "$ok"
}

# The app's own log when a flow stopped: the last lines Waybi wrote, sheet opens and closes and warnings included.
# #1979's circle list (Dec 28) failed with only the screen to go on.
app_log() {
  echo "::group::The app's log when $1 stopped"
  adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|WaybiNet" | grep -v "\[Reanimated\] Dependencies" | tail -n 60 || true
  echo "::endgroup::"
  # The whole log too, as a file in the run's files, since 60 lines can miss what led up to it.
  local file; file="$(git rev-parse --show-toplevel)/native/waybi/$OUT/app-log-$(printf '%s' "$1" | tr -c 'A-Za-z0-9-' '-').txt"
  mkdir -p "$(dirname "$file")"; adb logcat -d > "$file" 2>/dev/null || true
}
on_screen() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/ui.xml \
    | grep -o 'text="[^"]*"\|content-desc="[^"]*"\|resource-id="[^"]*"' | grep -v '=""' | head -80
}
# After the first screens run, each run signs in as someone already in the made-up circles, which is how a blank screen
# after sign-in for someone in a circle was caught (#1720, #1723); screens_db_reset below keeps that.
# A flow's own takeScreenshot pictures. Maestro writes them into --test-output-dir when one is given, not beside the
# flow, so both places are searched (#1721 and #1727 ran their screens flows and published none of their pictures).
# Left out: Maestro's own failure pictures (screenshot-...) and the shared start's welcome, sign-in and home, which
# every flow takes on its way in.
flow_shots() {
  local here="$1" out="$2"; shift 2
  { find "$here" -maxdepth 1 -name '*.png'; [ -d "$out" ] && find "$out" -name '*.png' "$@"; } \
    | grep -vE '/(screenshot-[^/]*|01-welcome|02-sign-in|03-home)\.png$' || true
}
source scripts/ciTimeBudget.sh
# Every screens run after the first starts from the same database: the one the first run (home, light) left. A flow
# that changes a setting (look-now saves Never) would otherwise leave it for the next pass of the same flow, so the
# folded Fold 8 pass started from the light pass's choice (#1795, Dec 24). The saved copy is taken after home, so every
# later run still signs in as someone already in the made-up circles (#1720, #1723). Only the Realtime Database holds
# the test person's data; Firestore keeps the server's own config and counts. About a second each.
SCREENS_DB="${RUNNER_TEMP:-/tmp}/screens-db.json"
screens_runs=0
screens_db_reset() {
  local url="http://127.0.0.1:9000/.json?ns=moondreams-dev-apps-default-rtdb"
  if [ "$screens_runs" -eq 0 ]; then
    :
  elif [ ! -s "$SCREENS_DB" ]; then
    if curl -sf -H 'Authorization: Bearer owner' "$url" -o "$SCREENS_DB"; then
      echo "Screens: saved the test data after the first run ($(wc -c < "$SCREENS_DB") bytes)."
    else
      status=1; echo "::error::Couldn't save the test database after the first screens run."
    fi
  else
    local t0; t0=$(date +%s%N)
    if curl -sf -X PUT -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' --data-binary "@$SCREENS_DB" "$url" -o /dev/null; then
      echo "Screens: put the saved test data back in $(( ($(date +%s%N) - t0) / 1000000 )) ms."
    else
      status=1; echo "::error::Couldn't put the test database back before a screens run."
    fi
  fi
  screens_runs=$((screens_runs + 1))
}
# A screens flow can set the phone up first and put it back after, with lines like
#   # ci-phone-before: cmd appops set dev.moondreams.waybi RUN_ANY_IN_BACKGROUND ignore
#   # ci-phone-after: cmd appops set dev.moondreams.waybi RUN_ANY_IN_BACKGROUND allow
# each run as `adb shell` around every run of that flow (light, dark, each Fold size). For states the CI phone doesn't
# start in, like a permission turned off (#1759), so the real screen is pictured rather than a drawing of it.
phone_setup() {
  local file=".maestro/screens/$1.yaml" when=$2 line
  [ -f "$file" ] || return 0
  while IFS= read -r line; do
    timeout 20 adb shell $line < /dev/null > /dev/null 2>&1 || echo "::warning::$1: ci-phone-$when step failed: $line"
  done < <(sed -n "s/^# ci-phone-$when: //p" "$file")
  # And a script run here, from native/waybi, for what adb shell alone can't do (Dec 31): only the lines named below,
  # never one with "..". A failed one fails the flow's run; RUNOUT is the run's folder, for its files.
  #   # ci-host-after: bash scripts/ciMapReturn.sh   times the Map tab with 20,000 spots kept (map-return.yaml)
  local rc=0
  while IFS= read -r line; do
    case "$line" in
      *..*) echo "::error::$1: ci-host-$when line refused: $line"; rc=1; continue ;;
      'bash scripts/ciMapReturn.sh') ;;
      *) echo "::error::$1: ci-host-$when line refused: $line"; rc=1; continue ;;
    esac
    RUNOUT="$3" timeout 900 $line < /dev/null || { echo "::error::$1: ci-host-$when step failed: $line"; rc=1; }
  done < <(sed -n "s/^# ci-host-$when: //p" "$file")
  return "$rc"
}
# home runs first in both modes whenever any screens flow runs: light then dark back to back from the same start, so a
# flow that leaks state into the next shows up there first, named, with what was on screen.
if [ ${#screens[@]} -gt 0 ] && [ -e .maestro/screens/home.yaml ]; then
  rest=(); for n in "${screens[@]}"; do [ "$n" = home ] || rest+=("$n"); done
  screens=(home "${rest[@]}")
fi
if [ ${#screens[@]} -gt 0 ]; then
  mkdir -p "$OUT/screens"
  # Light only, by the owner's rule for every app (Dec 22): dark is established, so a PR asks for dark pictures with the
  # dark-screens label only when it adds a new kind of element or changes dark mode itself. The theme-switch check
  # below still runs on every map screen; its pictures stay in the run's files, not on the PR.
  modes=(light); [ "${DARK_SCREENS:-false}" = true ] && modes=(light dark)
  # Which runs this runner makes: scripts/ciScreensPlan.py shares every (mode or phone, flow) run over the screens runners
  # by how long each took on the latest measured runs (.maestro/screens/times.json), with only as many runners as the work needs (ten
  # at most). Before, a spread run gave each runner one phone's whole pass, and #2020's 24 changed flows ran three of them
  # past the 70-minute limit. home runs first on each runner, so each runner's saved test data is the copy taken after home.
  # Each run made is written to ran-<part>.txt, and the closing check holds them to the plan: each once, none missing.
  devices=("fold-folded:1248x1972:420:gesture" "fold-unfolded:1828x2448:400:gesture" "three-button:::threebutton"
    "oneplus-12:1080x2376:480:threebutton:1.3")
  ran_file="$OUT/screens/ran-$PART.txt"; : > "$ran_file"
  mapfile -t plan < <(python3 scripts/ciScreensPlan.py --part "$PART")
  # Light and dark on the Pixel 7 as it starts; each phone's size, density, text size and navigation for its runs.
  # When a flow needed a second tap (lib/to-tab.yaml's second-tap picture), the app's [Tabs], [Nav] and [Route] lines
  # from that flow (src/debug/navLog.ts, dev builds, which the CI build is: Metro serves it with --dev-client), kept for
  # the job's summary, since the second tap saves the flow and its log would otherwise never be printed.
  nav_after() {
    local name=$1 kind=$2 since=$3
    ls .maestro/screens/second-tap-*.png > /dev/null 2>&1 || return 0
    adb logcat -d -T "$since" 2>/dev/null | grep -E "\[(Tabs|Nav|Route)\]" | sed -E 's/^.*(\[(Tabs|Nav|Route)\].*)$/\1/' \
      | head -n 40 > "$OUT/screens/navlog--$name--$kind.txt"
  }
  # One screens flow. When it fails and the phone's log shows the app couldn't download an asset (a font) from the test
  # server, the dev-only error box sits over the screen (#2019's run, Dec 28): that's the test server's fault, named as
  # such, and the flow starts once more from the same test data. Any other failure, or a second, stands.
  screens_mtest() {
    local name=$1 runout=$2 kind=$3 since=$4 rc asset
    (cd .maestro/screens && mtest "Screens: $name" "$name.yaml" --test-output-dir "../../$runout" > "../../$runout/maestro.log" 2>&1)
    rc=$?
    { [ "$rc" -eq 0 ] || [ "$rc" -eq 125 ]; } && return "$rc"
    asset=$(adb logcat -d -T "$since" 2>/dev/null | grep -oE "Unable to download asset from url: http://10\.0\.2\.2:8081[^ ]*" | head -n 1)
    [ -n "$asset" ] || return "$rc"
    asset=$(printf '%s' "$asset" | grep -oE "unstable_path=[^&]*" | sed 's/%2F/\//g; s/%40/@/g' | xargs -r basename)
    echo "::warning::The test server couldn't serve ${asset:-an asset} to the phone during $name ($kind), so the dev error box covered the screen: the test server's fault, not Waybi's. $name starts once more."
    echo "- \`$name\` on $kind: ${asset:-an asset}" >> "$OUT/screens/asset-retries.txt"
    cat "$runout/maestro.log"
    mv "$runout/maestro.log" "$runout/maestro-try1.log"
    screens_db_reset
    (cd .maestro/screens && mtest "Screens: $name" "$name.yaml" --test-output-dir "../../$runout" > "../../$runout/maestro.log" 2>&1)
  }
  run_mode() {
    local mode=$1 name=$2 since runout rc arc other shot
    adb shell cmd uimode night "$([ "$mode" = dark ] && echo yes || echo no)"
    runout="$OUT/screens/run-$mode-$name"; mkdir -p "$runout"
    screens_db_reset
    resources
    echo "::group::Screens: $name ($mode)"
    phone_setup "$name" before
    since=$(phone_clock)
    screens_mtest "$name" "$runout" "$mode" "$since"
    rc=$?
    phone_setup "$name" after "$runout" || { [ "$rc" -eq 0 ] && rc=1; }
    cat "$runout/maestro.log"
    echo "::endgroup::"
    if [ "$rc" -eq 125 ]; then
      status=1; return 125
    elif [ "$rc" -ne 0 ]; then
      status=1
      echo "::error::The screens flow $name failed with the phone $mode."
      echo "\`$name\` failed with the phone $mode." >> "$OUT/screens/$FAILS_NAME"
      adb exec-out screencap -p > "$OUT/screens/${name}--stopped--$mode.png"
      echo "::group::On screen when $name stopped ($mode)"; on_screen; echo "::endgroup::"; app_log "${name:-the flow}"
    fi
    # Its screenshots, named for the flow and the mode; Maestro's own failure shots stay in the run's files.
    nav_after "$name" "$mode" "$since"
    # How long each screen the flow opened took to show (src/debug/loadTime.ts), on the Pixel 7 only, so runs compare:
    # a PR that changes a screen shows its first open and return from here (its "**Load time:**" line).
    adb logcat -d -T "$since" 2>/dev/null | grep -oE '\[load\] [^ ]+ (first|return) [0-9]+ ms' >> "$OUT/screens/load-lines-$PART.txt" || true
    while IFS= read -r shot; do
      mv "$shot" "$OUT/screens/${name}--$(basename "$shot" .png)--$mode.png"
    done < <(flow_shots .maestro/screens "$runout" -not -path '*/after-theme/*')
    # Switching the phone's theme with the screen open (#1653: Android map pins vanished on a theme switch): a flow
    # with <name>.after-theme.yaml beside it is left on its screen, the phone switches to the other theme, and that
    # file checks what must still be there (the pins, the key words) and takes its pictures. The app is never restarted.
    if [ "$rc" -eq 0 ] && [ -e ".maestro/screens/$name.after-theme.yaml" ]; then
      other="$([ "$mode" = dark ] && echo light || echo dark)"
      adb shell cmd uimode night "$([ "$other" = dark ] && echo yes || echo no)"
      sleep 3
      echo "::group::Screens: $name, switched from $mode to $other with the screen open"
      (cd .maestro/screens && mtest "Screens: $name after the theme switch" "$name.after-theme.yaml" --test-output-dir "../../$runout/after-theme" > "../../$runout/after-theme.log" 2>&1)
      arc=$?
      cat "$runout/after-theme.log"
      echo "::endgroup::"
      if [ "$arc" -eq 125 ]; then
        status=1
      elif [ "$arc" -ne 0 ]; then
        status=1
        echo "::error::$name lost what it checks when the phone switched from $mode to $other with the screen open (a bug people would see)."
        echo "\`$name\` lost what it checks when the phone switched from $mode to $other with the screen open: a bug people would see." >> "$OUT/screens/$FAILS_NAME"
        adb exec-out screencap -p > "$OUT/screens/${name}--after-switch-stopped--$mode.png"
        echo "::group::On screen when $name stopped after the switch ($mode)"; on_screen; echo "::endgroup::"; app_log "${name:-the flow}"
      fi
      # Pictures taken after the switch keep the theme they started in, with after-switch in their name.
      mkdir -p "$OUT/screens/theme-switch"
      while IFS= read -r shot; do
        mv "$shot" "$OUT/screens/theme-switch/${name}--after-switch-$(basename "$shot" .png)--$mode.png"
      done < <(flow_shots .maestro/screens "$runout/after-theme")
      adb shell cmd uimode night "$([ "$mode" = dark ] && echo yes || echo no)"
      sleep 2
    fi
  }
  phone_on() {
    local spec=$1
    IFS=: read -r dev size density nav font <<< "$spec"
    if [ -n "$size" ]; then adb shell wm size "$size"; adb shell wm density "$density"; fi
    if [ -n "$font" ]; then adb shell settings put system font_scale "$font"; fi
    if [ "$nav" = threebutton ]; then
      adb shell cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton || true
      sleep 3
    fi
    # Check the phone really changed, so a typo in a device line can't pass with the wrong pictures (#1780's first green
    # run showed gesture navigation under "Three-button navigation").
    if [ -n "$size" ] && ! adb shell wm size | grep "Override size: $size" > /dev/null; then
      status=1; echo "::error::The emulator did not switch to $size for $dev."
      echo "The emulator did not switch to the $dev screen size." >> "$OUT/screens/$FAILS_NAME"
    fi
    if [ "$nav" = threebutton ] && ! adb shell cmd overlay list | grep -F '[x] com.android.internal.systemui.navbar.threebutton' > /dev/null; then
      status=1; echo "::error::The emulator did not switch to three-button navigation."
      echo "The emulator did not switch to three-button navigation." >> "$OUT/screens/$FAILS_NAME"
    fi
  }
  phone_off() {
    local spec=$1
    IFS=: read -r dev size density nav font <<< "$spec"
    if [ -n "$size" ]; then adb shell wm size reset; adb shell wm density reset; fi
    if [ -n "$font" ]; then adb shell settings put system font_scale 1.0; fi
    if [ "$nav" = threebutton ]; then adb shell cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.gestural || true; sleep 3; fi
  }
  run_phone() {
    local dev=$1 name=$2 since runout rc shot
    runout="$OUT/screens/run-$dev-$name"; mkdir -p "$runout"
    screens_db_reset
    resources
    echo "::group::Screens: $name ($dev)"
    phone_setup "$name" before
    since=$(phone_clock)
    screens_mtest "$name" "$runout" "$dev" "$since"
    rc=$?
    phone_setup "$name" after "$runout" || { [ "$rc" -eq 0 ] && rc=1; }
    cat "$runout/maestro.log"
    echo "::endgroup::"
    if [ "$rc" -eq 125 ]; then
      status=1; return 125
    elif [ "$rc" -ne 0 ]; then
      status=1
      echo "::error::The screens flow $name failed on $dev."
      echo "\`$name\` failed on $dev." >> "$OUT/screens/$FAILS_NAME"
      adb exec-out screencap -p > "$OUT/screens/${name}--stopped--$dev.png"
      echo "::group::On screen when $name stopped ($dev)"; on_screen; echo "::endgroup::"; app_log "${name:-the flow}"
      crash_log "$name on $dev"
    fi
    # The home flow ends on the map: check its controls are fully on screen (OnePlus 12 at larger text, Dec 25).
    if [ "$name" = home ] && [ "$rc" -eq 0 ] && ! map_controls_on_screen "$dev"; then
      status=1
      adb exec-out screencap -p > "$OUT/screens/home--map-control-cut--$dev.png"
    fi
    # The tab bar flow ends on Sharing with the bar showing: check its labels against where Android draws its own bar.
    if [ "$name" = tab-bar ] && [ "$rc" -eq 0 ] && ! tab_labels_clear "$dev"; then
      status=1
      adb exec-out screencap -p > "$OUT/screens/tab-bar--labels-covered--$dev.png"
    fi
    nav_after "$name" "$dev" "$since"
    while IFS= read -r shot; do
      mv "$shot" "$OUT/screens/${name}--$(basename "$shot" .png)--$dev.png"
    done < <(flow_shots .maestro/screens "$runout" -not -path '*/after-theme/*')
  }
  # Coming back to the map with the What's new card, over and over from a fresh start: on Dec 27 Waybi closed by itself
  # there once, on this screen only, and left no reason (#1918). Runs when a PR changes the What's new screens.
  run_again() {
    local dev=$1 n runout rc
    for n in 1 2 3 4 5; do
      if out_of_time; then not_run+=("whats-new-again $n ($dev)"); continue; fi
      runout="$OUT/screens/run-$dev-whats-new-again-$n"; mkdir -p "$runout"
      screens_db_reset
      resources
      adb logcat -c || true
      echo "::group::Back to the map with the card, start $n of 5 ($dev)"
      (cd .maestro/ci && mtest "Back to the map with the card, start $n" whats-new-again.yaml --test-output-dir "../../$runout" > "../../$runout/maestro.log" 2>&1)
      rc=$?
      cat "$runout/maestro.log"
      echo "::endgroup::"
      if [ "$rc" -eq 125 ]; then
        status=1
      elif [ "$rc" -ne 0 ]; then
        status=1
        echo "::error::Coming back to the map with the What's new card failed on $dev, start $n of 5."
        echo "Coming back to the map with the What's new card failed on $dev, start $n of 5." >> "$OUT/screens/$FAILS_NAME"
        adb exec-out screencap -p > "$OUT/screens/whats-new-again--stopped-$n--$dev.png"
        echo "::group::On screen when it stopped ($dev)"; on_screen; echo "::endgroup::"; app_log "${name:-the flow}"
        crash_log "Back to the map with the card, start $n"
      fi
    done
  }
  on_phone=""
  for item in "${plan[@]}"; do
    kind="${item%%|*}"; name="${item#*|}"
    case "$kind" in
      light|dark)
        [ -n "$on_phone" ] && { phone_off "$on_phone"; on_phone=""; }
        if out_of_time; then not_run+=("$name ($kind)"); continue; fi
        run_mode "$kind" "$name" || [ $? -ne 125 ] || continue
        ;;
      *)
        spec=""; for s in "${devices[@]}"; do [ "${s%%:*}" = "$kind" ] && spec=$s; done
        [ -n "$spec" ] || { status=1; echo "::error::The screens plan names a phone this script doesn't know: $kind."; continue; }
        if [ "$on_phone" != "$spec" ]; then
          [ -n "$on_phone" ] && phone_off "$on_phone"
          adb shell cmd uimode night no
          phone_on "$spec"; on_phone=$spec
        fi
        if [ "$name" = whats-new-again ]; then
          run_again "$kind"
        else
          if out_of_time; then not_run+=("$name ($kind)"); continue; fi
          run_phone "$kind" "$name" || [ $? -ne 125 ] || continue
        fi
        ;;
    esac
    echo "$item" >> "$ran_file"
  done
  [ -n "$on_phone" ] && phone_off "$on_phone"
  adb shell cmd uimode night no
  # Every second tap a flow needed (lib/to-tab.yaml and the like save a picture named second-tap-<what>), in the job's
  # summary with the flow and the phone, so they can be counted and seen to stop once the app no longer loses taps
  # (three lost first tab taps on Dec 28).
  if [ -s "$OUT/screens/asset-retries.txt" ]; then
    { echo "### Flows started once more because the test server couldn't serve an asset ($(wc -l < "$OUT/screens/asset-retries.txt"))"; cat "$OUT/screens/asset-retries.txt"; } >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  fi
  seconds=$(find "$OUT/screens" -maxdepth 1 -name '*--second-tap-*--*.png' 2>/dev/null | sort)
  if [ -n "$seconds" ]; then
    {
      echo "### Second taps in the screens flows ($(printf '%s\n' "$seconds" | wc -l))"
      while IFS= read -r shot; do
        line=$(basename "$shot" .png | sed -E 's#^(.+)--second-tap-(.+)--(.+)$#\1|\2|\3#')
        flow=${line%%|*}; rest=${line#*|}; tab=${rest%%|*}; kind=${rest#*|}
        echo "- \`$flow\`: $tab, on $kind"
        nav="$OUT/screens/navlog--$flow--$kind.txt"
        if [ -s "$nav" ]; then
          echo '  ```'; sed 's/^/  /' "$nav"; echo '  ```'
        else
          echo "  (no [Tabs], [Nav] or [Route] lines from the app in this flow)"
        fi
      done <<< "$seconds"
    } >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
    printf '%s\n' "$seconds" | sed -E 's#.*/([^/]+)--second-tap-(.+)--(.+)\.png$#::warning::\1 needed a second tap (\2) on \3.#'
  fi
fi
# Tracking after power saving (Dec 24), about 10 minutes, only for PRs that change tracking (mobile-qa.yml sets
# POWER_SAVE), in its own part, power-save (with Live with Waybi closed it took the live part past 87 minutes, #2053).
if { runs power-save || runs power-save-moved; } && [ "${POWER_SAVE:-false}" = true ]; then
  # power-save-moved: the morning case with the phone moved while the mode was on (#2053); power-save: still.
  [ "$PART" = power-save-moved ] && export MORNING_CASE=moved
  mkdir -p "$OUT/power-save"
  # Maestro's setLocation would leave a test provider at its own place that the feed can't move (Dec 30, #2051's
  # step proof), so the flow skips it (PHONE_SET) and the phone is checked to follow the feed first.
  bash scripts/ciLocationFollows.sh "before power saving's flow" || { echo "::error::Tracking after power saving: the phone's location doesn't follow the test feed, so this part can't judge Waybi."; status=1; }
  echo "::group::Tracking after power saving: with Waybi open"
  (cd .maestro/ci && mtest "Tracking after power saving" power-save.yaml -e PHONE_SET=yes --test-output-dir "../../$OUT/power-save" > "../../$OUT/power-save/maestro.log" 2>&1)
  rc=$?
  cat "$OUT/power-save/maestro.log"
  echo "::endgroup::"
  if [ "$rc" -eq 125 ]; then
    status=1
  elif [ "$rc" -ne 0 ]; then
    status=1
    echo "::error::Tracking after power saving: the part with Waybi open failed (power-save/maestro.log)."
    adb exec-out screencap -p > "$OUT/power-save/stopped-open.png"
    echo "::group::Tracking after power saving: on screen when it stopped"; on_screen; echo "::endgroup::"
    crash_log "Tracking after power saving"
  elif ! bash scripts/ciPowerSave.sh; then
    status=1
  fi
fi
# The more part (mobile-qa.yml): flows nothing ran until Dec 28, on their own runner since core is near its limit.
# The location asks first, on a fresh install with nothing granted; then .maestro/ci/more.yaml on one signed-in
# install: circles, places, who hears about each place, open in maps, an invite opened cold, signing out and in again;
# then the map's circle list opened 24 times (.maestro/ci/circle-list.yaml), the shared sheet's lost open (#1872).
if runs more; then
  # more.yaml (circles, places, who hears, open in maps, invites, signing in again) is out until its flows match the app
  # (#1995); its lines are back on scripts/checks/runInCi.notRunYet.txt.
  for file in location-ask.yaml circle-list.yaml; do
    flow=${file%.yaml}
    mkdir -p "$OUT/$flow"
    # The circle check counts, from the app's log, the closes the sheet library reported without first reporting the
    # sheet moving away (packages/native-ui/src/Sheet.tsx logs each in test builds): the close that left a sheet that
    # never opened again (#1872). A pass that met some is proof the fix holds; one that met none says so.
    [ "$flow" = circle-list ] && adb logcat -c 2>/dev/null
    # While location-ask runs, the phone's busiest processes every 3 seconds, so a slow Android question can be told
    # apart from Waybi keeping the phone busy (#2020, Dec 28: the first ANR came with no CPU list in the log).
    sampler=""
    if [ "$flow" = location-ask ]; then
      : > "$OUT/$flow/top.txt"
      ( while :; do echo "== $(adb shell date +%H:%M:%S 2>/dev/null)"; adb shell top -b -n 1 -m 6 2>/dev/null | tail -n 7; sleep 3; done ) >> "$OUT/$flow/top.txt" 2>&1 &
      sampler=$!
    fi
    # location-ask is the first flow on a phone that booted a minute before. Let it settle: wait until the phone's load
    # (1-minute average, 2 cores) is under 2 or 60 seconds have passed, and print it either way (Dec 28: Android's own
    # permission screen stopped responding there twice, on #2019 and #2020).
    if [ "$flow" = location-ask ]; then
      settle_start=$(date +%s); load=""
      while :; do
        load=$(adb shell cat /proc/loadavg 2>/dev/null | cut -d' ' -f1)
        awk -v l="${load:-9}" 'BEGIN { exit !(l < 2) }' && break
        [ $(( $(date +%s) - settle_start )) -ge 60 ] && break
        sleep 5
      done
      echo "Before location-ask: the phone's load was ${load:-unknown} after $(( $(date +%s) - settle_start )) seconds of waiting (under 2 is settled)."
      adb logcat -c 2>/dev/null
    fi
    tries=1
    while :; do
      (cd .maestro/ci && mtest "More: $flow" "$file" --test-output-dir "../../$OUT/$flow" > "../../$OUT/$flow/maestro.log" 2>&1)
      rc=$?
      # Once only, and only when Android closed its own permission screen (its ANR, or its force-closing): location-ask
      # runs again from a fresh install (its open.yaml clears the app's state). Any other failure, or a second, fails.
      if [ "$rc" -ne 0 ] && [ "$flow" = location-ask ] && [ "$tries" -eq 1 ] &&
        adb logcat -d -b main,system,events 2>/dev/null | grep -E "ANR in .*permissioncontroller|Force finishing activity com\.google\.android\.permissioncontroller" > /dev/null; then
        echo "::warning::Android closed its own permission screen during location-ask (try 1 of 2), so location-ask runs once more from a fresh install. The first try's log:"
        cat "$OUT/$flow/maestro.log"
        echo "::group::location-ask try 1: Android closing its permission screen, and its ANR report if it wrote one"
        adb logcat -d -b main,system,events 2>/dev/null | grep -E "Force finishing activity" | head -5
        adb logcat -d -b main,system 2>/dev/null | grep -A40 -E "ANR in .*permissioncontroller" | head -60
        echo "::endgroup::"
        mv "$OUT/$flow/maestro.log" "$OUT/$flow/maestro-try1.log"
        # The second try's question times replace the first's.
        find .maestro/ci -maxdepth 1 -name 'screenshot-ask-*.png' -delete 2>/dev/null
        tries=2
        adb logcat -c 2>/dev/null
        continue
      fi
      break
    done
    [ "$tries" -eq 2 ] && [ "$rc" -eq 0 ] && echo "::warning::location-ask passed on its second try, after Android closed its own permission screen on the first (2 tries)."
    if [ "$rc" -eq 125 ]; then
      status=1
    elif [ "$rc" -ne 0 ]; then
      status=1
      [ "$tries" -eq 2 ] && echo "::error::location-ask failed on its second try too (2 tries)."
      echo "::error::$file failed ($flow/maestro.log)."
      cat "$OUT/$flow/maestro.log"
      crash_log "More: $flow"
      echo "::group::$flow: on screen when it stopped"
      on_screen
      echo "::endgroup::"
      app_log "$flow"
    fi
    # How long each of Android's questions took to show after the tap that asks it (location-ask.yaml keeps each time in
    # a picture's name), and whether Android's own permission screen stopped responding (an ANR, #2020 on Dec 28).
    [ -n "$sampler" ] && kill "$sampler" 2>/dev/null
    if [ "$flow" = location-ask ]; then
      echo "::group::location-ask: the phone's busiest processes every 3 seconds"
      cat "$OUT/$flow/top.txt"
      echo "::endgroup::"
      for which in location while-using all-the-time notifications; do
        ask=$(find .maestro/ci "$OUT/$flow" -name "screenshot-ask-$which-*ms.png" 2>/dev/null | head -1 | sed -nE 's/.*-([0-9]+)ms\.png$/\1/p')
        if [ -z "$ask" ]; then
          echo "Android's $which question: not reached, or not shown within 20 seconds."
        elif [ "$ask" -gt 10000 ]; then
          echo "::warning::Android's $which question took $((ask / 1000)) seconds to show (over 10)."
        else
          echo "Android's $which question showed after $((ask / 1000)) seconds."
        fi
      done
      anr=$(adb logcat -d -b events,main,system 2>/dev/null | grep -E "ANR in .*permissioncontroller" | head -1)
      if [ -n "$anr" ]; then
        echo "::warning::Android's own permission screen stopped responding during location-ask: ${anr}"
        # The ANR's own report: what each process was using when it happened.
        echo "::group::location-ask: Android's report of the ANR"
        adb logcat -d -b main,system 2>/dev/null | grep -A40 -E "ANR in .*permissioncontroller" | head -60
        echo "::endgroup::"
      fi
    fi
    if [ "$flow" = circle-list ]; then
      bad=$(adb logcat -d | grep -c "\[Sheet\] closed without moving away" || true)
      closes=$(adb logcat -d | grep -c "\[Sheet\] closed" || true)
      if [ "${bad:-0}" -gt 0 ]; then
        echo "The circle list met ${bad} of ${closes} closes reported without the sheet moving away first, the kind that left a sheet that never opened again (#1872)."
      else
        echo "The circle list met none of the closes reported without the sheet moving away first (of ${closes} closes), so this run doesn't test #1872's fix."
      fi
    fi
  done
fi
# Arriving at places (#1605, the switch-on PR on #1707), about 18 minutes, for PRs that change tracking or places
# (mobile-qa.yml's tracking paths cover both), in its own part, places: a real arrival at a watched place is saved,
# nothing is saved while no circle hears or without location all the time (scripts/ciPlaceArrival.sh), and an arrival
# kept offline goes once the phone is back, but never once nobody hears (.maestro/ci/visits-offline.yaml). It runs on
# every release and whenever tracking or places change; in live, after tracking after power saving, it took that part
# past its limit (Dec 28).
if runs places; then
  mkdir -p "$OUT/place-arrival"
  echo "::group::Arriving at places: signing in and starting tracking"
  (cd .maestro/ci && mtest "Arriving at places" power-save.yaml --test-output-dir "../../$OUT/place-arrival" > "../../$OUT/place-arrival/maestro.log" 2>&1)
  rc=$?
  cat "$OUT/place-arrival/maestro.log"
  echo "::endgroup::"
  if [ "$rc" -eq 125 ]; then
    status=1
  elif [ "$rc" -ne 0 ]; then
    status=1
    echo "::error::Arriving at places: signing in and starting tracking failed (place-arrival/maestro.log)."
    adb exec-out screencap -p > "$OUT/place-arrival/stopped-open.png"
    crash_log "Arriving at places"
  else
    bash scripts/ciPlaceArrival.sh || status=1
    mkdir -p "$OUT/visits-offline"
    rc=0; (cd .maestro/ci && mtest "Visits sent once back online" visits-offline.yaml --test-output-dir "../../$OUT/visits-offline" > "../../$OUT/visits-offline/maestro.log" 2>&1) || rc=$?
    if [ "$rc" -eq 125 ]; then
      status=1
    elif [ "$rc" -ne 0 ]; then
      status=1
      echo "::error::Visits sent once back online failed (visits-offline/maestro.log)."
      cat "$OUT/visits-offline/maestro.log"
      adb exec-out screencap -p > "$OUT/visits-offline/stopped.png"
      echo "::group::Visits sent once back online: what the phone's place watch said"
      adb logcat -d -s WaybiPlaces:V < /dev/null | tail -n 40 || true
      echo "::endgroup::"
      crash_log "Visits sent once back online"
    fi
    # It turns airplane mode on and off; stopped midway it leaves it on, and every later flow loses Metro.
    adb shell cmd connectivity airplane-mode disable >/dev/null 2>&1 || true
  fi
fi
# Live with Waybi closed (#1805), about 20 minutes, so only for releases (a version change in app.config.js), the live-closed label
# and PRs that change tracking or Live (mobile-qa.yml sets LIVE_CLOSED). It runs last.
# In two parts, so each fits its limit: live (Waybi closed for 13 minutes, the renewals, no new fix) and live-doze
# (Doze, 20 minutes). Run as one (PART=all, by hand), every stage runs.
if { runs live || runs live-doze; } && [ "${LIVE_CLOSED:-false}" = true ]; then
  case "$PART" in live) export LIVE_STAGES=closed ;; live-doze) export LIVE_STAGES=doze ;; *) export LIVE_STAGES=all ;; esac
  mkdir -p "$OUT/live-closed"
  # As for power saving: no Maestro setLocation (PHONE_SET), and the phone checked to follow the feed first (Dec 30:
  # Live never started on a fresh phone at c74f6a171 with the fused fix stuck at setLocation's place).
  bash scripts/ciLocationFollows.sh "before Live's flow" || { echo "::error::Live with Waybi closed: the phone's location doesn't follow the test feed, so this part can't judge Waybi."; status=1; }
  echo "::group::Live with Waybi closed: with Waybi open"
  (cd .maestro/ci && mtest "Live with Waybi closed" live-closed.yaml -e PHONE_SET=yes --test-output-dir "../../$OUT/live-closed" > "../../$OUT/live-closed/maestro.log" 2>&1)
  rc=$?
  cat "$OUT/live-closed/maestro.log"
  echo "::endgroup::"
  if [ "$rc" -eq 125 ]; then
    status=1
  elif [ "$rc" -ne 0 ]; then
    status=1
    echo "::error::Live with Waybi closed: the part with Waybi open failed (live-closed/maestro.log)."
    adb exec-out screencap -p > "$OUT/live-closed/stopped-open.png"
    echo "::group::Live with Waybi closed: on screen when it stopped"; on_screen; echo "::endgroup::"
    crash_log "Live with Waybi closed"
  elif [ -n "${PROBE_MORNING:-}" ]; then
    echo "Probe (#2051): Live with Waybi closed is left out."
  elif ! bash scripts/ciLiveClosed.sh; then
    status=1
    # Where Live stopped: the tracking service's own lines (development builds), each event with its mode and Live,
    # each wake planned and fired, each Live send asked and written (Dec 30, #2022's unexplained stop).
    echo "::group::Live with Waybi closed: the tracking service's trace (newest 400 lines)"
    timeout 30 adb logcat -d -s WaybiTracking:I < /dev/null 2>/dev/null | grep " trace " | cut -c1-300 | tail -n 400
    echo "::endgroup::"
  fi
fi
check_planned
report_not_run
report_app_closed
exit "$status"
