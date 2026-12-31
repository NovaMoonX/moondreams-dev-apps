#!/usr/bin/env bash
# Live keeps going with Waybi closed (#1805). Nova's partner saw her "20 minutes ago" while she was on Live: the app
# renewed a 10-minute Live lease, and once Android closed Waybi nothing renewed it. This check runs the app that way:
#   1. Waybi open: the test person on Live in a circle (.maestro/ci/live-closed.yaml), Live spots arriving.
#   2. Waybi's task removed from recents, as a swipe does (no swipe works on CI's emulator; not a force stop),
#      and 13 real minutes of new spots fed to the emulator: Live spots must keep arriving past the old 10 minutes,
#      and past several of the 5-minute leases that test builds on the test database get in place of a day (#1838).
#      The tracking service asks the server whether Live is still wanted and renews the lease each time (its
#      liveCheck.renewed counter), so the renewals must show up too.
# What it doesn't prove: the screen stays on (a real phone dozes), so this is Android closing the app, not a day in a
# pocket; and the short lease stands in for a day, so it can't catch something that only goes wrong slowly.
# The phone's clock isn't moved any more: with only the phone's clock moved and the test servers on real time, the
# phone stopped writing to the test database at the first move (Dec 24), so that couldn't show a day passing.
# Called by ciFlows.sh for a release (app.config.js changes), the live-closed label, or a change to tracking or Live code.
# LIVE_STAGES picks what runs after Waybi is closed, so the stages fit two runners' limits (Dec 30: all of them took
# about 52 minutes, past the live part's 65 with setup): closed (2 and 2b, in the live part), doze (3 only, after a
# 3-minute check that Live goes on with Waybi closed, in the live-doze part), or all (every stage, as before).
LIVE_STAGES=${LIVE_STAGES:-all}
case "$LIVE_STAGES" in all | closed | doze) ;; *) echo "::error::Live with Waybi closed: LIVE_STAGES is '$LIVE_STAGES', not all, closed or doze."; exit 1 ;; esac
set -uo pipefail
cd "$(dirname "$0")/.."
OUT=.qa/ci/live-closed
mkdir -p "$OUT"
PKG=dev.moondreams.waybi
PROJECT=moondreams-dev-apps
DB="http://127.0.0.1:9000"
NS="$PROJECT-default-rtdb"
LOG="$OUT/live.txt"
: > "$LOG"

note() { echo "$*" | tee -a "$LOG"; }
fail() {
  echo "::error::Live with Waybi closed: $1"
  echo "$1" > "$OUT/failure.txt"
  adb exec-out screencap -p > "$OUT/stopped.png" 2>/dev/null || true
  echo "::group::Live with Waybi closed: crashes on the phone"
  adb logcat -d -b crash 2>/dev/null | tail -n 80 || true
  echo "::endgroup::"
  diagnose
  counters
  exit 1
}
# The tracking service's counters, from its saved preferences. run-as is given no input and a time limit: run with a
# shell and a wildcard it waited forever (#1817's first runs).
prefs() {
  local f
  for f in $(timeout 20 adb shell "run-as $PKG ls shared_prefs" < /dev/null 2>/dev/null | tr -d '\r'); do
    timeout 20 adb shell "run-as $PKG cat shared_prefs/$f" < /dev/null 2>/dev/null || true
  done
}
counters() {
  echo "::group::Tracking counters on the phone${1:+ ($1)}"
  echo "The emulator's newest location fix: $(timeout 20 adb shell dumpsys location < /dev/null 2>/dev/null | grep -m1 -oE 'last location=Location\[gps [^]]*\]' || echo none)"
  prefs | grep -oE '[a-zA-Z]+\.[a-zA-Z]+&quot;:[0-9]+' | sed 's/&quot;//' | sort -u || true
  echo "::endgroup::"
}
renewed() {
  prefs | grep -oE 'liveCheck\.renewed&quot;:[0-9]+' | grep -oE '[0-9]+$' | head -1
}
# What the phone and the database say, when a stage fails.
diagnose() {
  echo "::group::Live with Waybi closed: the database"
  for path in "waybi/circles/seed-circle-family/members/$ME" "waybi/liveWanted/$ME" "waybi/stream/$ME" "waybi/live/$ME"; do
    echo "$path: $(curl -s -H 'Authorization: Bearer owner' "$DB/$path.json?ns=$NS" | head -c 400)"
  done
  # Batched uploads from the tracking service: if none landed, the phone's own database writes never reach the emulator.
  echo "waybi/points/$ME (spots uploaded): $(curl -s -H 'Authorization: Bearer owner' "$DB/waybi/points/$ME.json?ns=$NS&shallow=true" | jq -r 'if type == "object" then length else . end' 2>/dev/null)"
  echo "::endgroup::"
  # What the app told the tracking service about the emulator (configureTrackingUploads), from its saved settings.
  echo "Upload settings saved on the phone: $(timeout 20 adb shell "run-as $PKG cat shared_prefs/waybi_tracking.xml" < /dev/null 2>/dev/null | grep -E 'emulatorHost|emulatorPort|debugAppCheck' | tr -d '\r\n' | sed 's/  */ /g')"
  echo "::group::Live with Waybi closed: what the phone's Firebase said"
  adb logcat -d < /dev/null | grep -iE "firebase|PersistentConnection|WebSocket|AppCheck|RepoOperation|WM-WorkerWrapper|SyncWorker|Using local emulators|TrackingService" | grep -vE "Reanimated|Failed to exchange debug token|Long monitor contention|X-Firebase-Locale" | tail -n 60 || true
  echo "::endgroup::"
  if [ -n "${RUNNER_TEMP:-}" ] && [ -f "$RUNNER_TEMP/emulators.log" ]; then
    echo "::group::Live with Waybi closed: the database emulator's log"
    grep -iE "database|websocket|rules|warn|error" "$RUNNER_TEMP/emulators.log" | tail -n 40 || true
    echo "::endgroup::"
  fi
  # The wake-up push that asks a closed app for Live: whether it reached the phone and what the app did with it.
  echo "::group::Live with Waybi closed: the wake-up push (FCM)"
  adb logcat -d < /dev/null | grep -iE "FirebaseMessaging|FCM|GCM|CloudMessag|RNFBMsg|RNFirebaseMsg|headless|liveWanted" | grep -vE "Reanimated" | tail -n 60 || true
  echo "::endgroup::"
  echo "::group::Live with Waybi closed: the tracking service and location"
  timeout 20 adb shell dumpsys activity services "$PKG" < /dev/null | grep -E "ServiceRecord|isForeground|startRequested" | head -n 10 || true
  timeout 20 adb shell dumpsys location < /dev/null | grep -iE "last location|gps provider|fused" | head -n 12 || true
  echo "::endgroup::"
  echo "::group::Live with Waybi closed: the app's and the tracking service's log"
  adb logcat -d -s WaybiTracking:V ReactNativeJS:V < /dev/null | grep -v "Reanimated" | tail -n 100 || true
  echo "::endgroup::"
}

host_ms() { echo $(( $(date +%s) * 1000 )); }

# The test person's account, and when their Live record last reached the database (server time, ms).
ME=$(curl -sf -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
  -d '{"email":["test.person@example.com"]}' \
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/$PROJECT/accounts:lookup" | jq -r '.users[0].localId')
[ -n "$ME" ] && [ "$ME" != null ] || fail "the test person's account wasn't found."
stream_at() {
  curl -sf -H 'Authorization: Bearer owner' "$DB/waybi/stream/$ME/updatedAt.json?ns=$NS" | tr -d '"' | grep -E '^[0-9]+$' || echo 0
}

# Spots along Fulton Street in Brooklyn, a few meters apart each step, so the phone sees someone walking. The
# emulator's console (adb emu geo fix) sets the GPS position; if the phone still has no location after the first few,
# Android's test provider for GPS takes over. The first runs fed spots that never arrived (last location=null) and
# didn't say why, so a failed feed now prints its answer once.
step=0
feed_mode=console
feed_said=0
# While 1, every feed gives the same spot: the phone sits still (the step doesn't move on).
holding=0
feed() {
  local lat lon out
  lat=$(awk -v s="$step" 'BEGIN { printf "%.6f", 40.6800 + s * 0.00008 }')
  lon=$(awk -v s="$step" 'BEGIN { printf "%.6f", -73.9500 + s * 0.00010 }')
  # Console (when used), GPS and network test providers, the feed ciPowerSave.sh and ciLocationFollows.sh use: the
  # fused fix follows only when every provider it reads is moved (Dec 30, #2051's step proof).
  [ "$feed_mode" = console ] && { adb emu geo fix "$lon" "$lat" > /dev/null 2>&1 || true; }
  out=$(timeout 15 adb shell cmd location providers set-test-provider-location gps --location "$lat,$lon" --accuracy 5 < /dev/null 2>&1) || true
  timeout 15 adb shell cmd location providers set-test-provider-location network --location "$lat,$lon" --accuracy 30 < /dev/null > /dev/null 2>&1 || true
  if [ -n "$out" ] && [ "$out" != OK ] && [ "$feed_said" = 0 ]; then note "Feeding a spot ($feed_mode) answered: $out"; feed_said=1; fi
  [ "$holding" = 1 ] || step=$((step + 1))
}
phone_has_location() {
  timeout 20 adb shell dumpsys location < /dev/null 2>/dev/null | grep "last location=Location" > /dev/null
}
# Where Android's own GPS fix is now ("lat,lon", or nothing). The emulator's console feed can keep answering OK while
# Android stops taking its spots: in #1917's and #1698's failures (Dec 25) the fix froze about 3.5 minutes after the
# emulator started, so the app had nothing new to send and the check blamed Live. Each minute the check now makes sure
# the fix moved with the fed spots, switches to the test provider when it didn't, and fails as "the phone got no spots"
# if that doesn't move it either, so a stopped feed is never reported as Live stopping.
phone_fix() {
  timeout 20 adb shell dumpsys location < /dev/null 2>/dev/null | grep -m1 -oE 'last location=Location\[[a-z]+ -?[0-9.]+,-?[0-9.]+' | grep -oE -- '-?[0-9.]+,-?[0-9.]+$' || true
}
last_fix=""
fix_moved() {
  local now_fix
  now_fix=$(phone_fix)
  if [ -n "$now_fix" ] && [ "$now_fix" != "$last_fix" ]; then last_fix=$now_fix; return 0; fi
  return 1
}
use_test_provider() {
  feed_mode=test
  timeout 15 adb shell appops set com.android.shell android:mock_location allow < /dev/null || true
  for prov in gps network; do
    timeout 15 adb shell cmd location providers add-test-provider "$prov" < /dev/null || true
    timeout 15 adb shell cmd location providers set-test-provider-enabled "$prov" true < /dev/null || true
  done
  note "Feeding spots through Android's test provider for GPS from now on."
}
# Feeds spots for $1 seconds and checks every minute that a Live spot arrived in the last 150 seconds (Live sends at
# least once a minute, moving or still). $2 names the stage for the log.
watch_live() {
  local secs=$1 stage=$2 limit=${3:-150} feeding=${4:-on} start now at age worst=0
  start=$(date +%s)
  while :; do
    if [ "$feeding" = off ]; then sleep 60; fi
    [ "$feeding" = off ] || for _ in 1 2 3 4; do feed; sleep 15; done
    # Sitting still, the fix stays put by design; the feed's own answer still shows a stopped feed.
    if [ "$feeding" != off ] && [ "$holding" = 0 ] && ! fix_moved; then
      if [ "$feed_mode" = console ]; then
        note "$stage: the phone's GPS fix stayed at '${last_fix:-none}' though spots were fed; switching to the test provider."
        use_test_provider
        for _ in 1 2 3 4; do feed; sleep 15; done
        fix_moved || fail "$stage: the phone got no spots: its GPS fix stayed at '${last_fix:-none}' with the console and the test provider both feeding, so this says nothing about Live."
      else
        fail "$stage: the phone got no spots: its GPS fix stayed at '${last_fix:-none}' with the test provider feeding, so this says nothing about Live."
      fi
    fi
    now=$(host_ms); at=$(stream_at)
    # No Live record at all: Live was turned off and its record removed, as the old 10-minute lease did (#1818).
    [ "$at" -gt 0 ] || fail "$stage, $(( ($(date +%s) - start) / 60 )) min: the Live record is gone, so Live was turned off."
    age=$(( (now - at) / 1000 ))
    [ "$age" -gt "$worst" ] && worst=$age
    note "$stage, $(( ($(date +%s) - start) / 60 )) min: newest Live spot ${age} s old, the phone's fix at ${last_fix} ($feed_mode)"
    [ "$age" -le "$limit" ] || fail "$stage: no Live spot for ${age} seconds (the newest is from $(date -u -d @$((at / 1000)) +%H:%M:%S) UTC)."
    [ $(( $(date +%s) - start )) -ge "$secs" ] && break
  done
  note "$stage: passed, newest spot never more than ${worst} s old."
}

adb shell svc power stayon true >/dev/null 2>&1 || true
adb shell settings put global auto_time 0 >/dev/null 2>&1 || true
adb shell cmd location set-location-enabled true >/dev/null 2>&1 || true
# Android's test provider for GPS from the start: the console feed has frozen in several runs (#1917, #1698, #2022 on
# Dec 29), and low-power fixes, which Live asks for while still, never come from the console's spot on this emulator.
use_test_provider
for _ in 1 2 3; do feed; sleep 10; done
phone_has_location || note "Android had no location after the first spots were fed."

# 1. Waybi open on the map, the test person on Live.
for _ in $(seq 1 12); do
  feed; sleep 10
  [ $(( ($(host_ms) - $(stream_at)) / 1000 )) -le 60 ] && break
done
[ $(( ($(host_ms) - $(stream_at)) / 1000 )) -le 60 ] || fail "Live never started with Waybi open (no Live spot in 2 minutes)."
note "Waybi open: Live spots arriving."

# The server mirrors each person's level into waybi/liveWanted, which the service reads to renew Live. Two quick level
# changes once left that copy on the older one, so Live stopped early (found here on Dec 24, fixed in #1845). The check
# waits up to a minute for the copy to say Live and fails if it doesn't: it never writes the copy itself.
wanted_level() { curl -s -H 'Authorization: Bearer owner' "$DB/waybi/liveWanted/$ME/seed-circle-family/level.json?ns=$NS" | tr -d '"'; }
circle_level() { curl -s -H 'Authorization: Bearer owner' "$DB/waybi/circles/seed-circle-family/members/$ME/level.json?ns=$NS" | tr -d '"'; }
note "$(date -u +%H:%M:%S) UTC: the circle says '$(circle_level)', the server's copy says '$(wanted_level)'."
for _ in $(seq 1 30); do [ "$(wanted_level)" = stream ] && break; sleep 2; done
if [ "$(wanted_level)" != stream ]; then
  echo "::group::Live with Waybi closed: the server function that copies levels, in the emulator's log"
  grep -iE "syncWaybiCircleMember" "${RUNNER_TEMP:-/tmp}/emulators.log" 2>/dev/null | tail -n 30 || true
  echo "::endgroup::"
  fail "the server's copy of the test person's level says '$(wanted_level)' while the circle says '$(circle_level)', so the service would turn Live off ($(date -u +%H:%M:%S) UTC)."
fi
note "The server's copy of the level says Live."

# 2. Closed from recents. The service keeps running; the app's screens and their timers are gone.
# No swipe closes an app from recents on CI's emulator: adb swipes, flings and Maestro's swipe all left the card in
# place, on Waybi and on Settings alike (Dec 24 test run). So the check removes Waybi's task from recents with
# `am stack remove`, the same task removal a swipe asks Android for (logged as "remove-task"). It is not a force stop:
# the process and the tracking service stay up. Nova's own swipe-away test on a phone covers the real gesture.
# Only "Recent #N:" lines count: dumpsys also lists earlier flows' Waybi tasks under mHiddenTasks, which recents
# never shows.
recent_lines() { adb shell dumpsys activity recents < /dev/null | grep -E "Recent #[0-9]+: Task\{[^}]* A=[0-9]*:$PKG"; }
in_recents() { recent_lines > /dev/null; }
adb shell input keyevent KEYCODE_HOME; sleep 2
TASK=$(recent_lines | head -n 1 | grep -oE 'Task\{[0-9a-f]+ #[0-9]+' | grep -oE '[0-9]+$')
[ -n "$TASK" ] || fail "Waybi wasn't in recents to close."
PID_BEFORE=$(adb shell pidof $PKG < /dev/null | tr -d '\r')
adb shell am stack remove "$TASK" < /dev/null
sleep 5
in_recents && fail "Waybi's task was still in recents after removing it: $(recent_lines | head -n 2 | tr -s ' ' | tr -d '\r')"
ACTIVITIES=$(adb shell dumpsys activity activities < /dev/null | grep -cE "ActivityRecord\{[^}]* $PKG/" || true)
note "Waybi's task $TASK removed from recents. Process $PID_BEFORE before, $(adb shell pidof $PKG < /dev/null | tr -d '\r' || echo none) after. Waybi screens left: $ACTIVITIES. Service: $(adb shell dumpsys activity services $PKG < /dev/null | grep -c TrackingService) running."
[ "$ACTIVITIES" -eq 0 ] || note "Waybi's screen was still there 5 seconds after its task was removed."
adb exec-out screencap -p > "$OUT/live-closed-03-closed.png" 2>/dev/null || true
counters "with Waybi open"
if [ "$LIVE_STAGES" = doze ]; then
  # The doze part: Live going on with Waybi closed for 3 minutes, moving, before Doze; the live part checks the 13
  # minutes, the renewals and no new fix.
  holding=0
  watch_live 180 "Closed, before Doze"
else
# Still first, then moving, with Waybi closed: what brings Live back from still is the case people hit (a phone left on
# a desk, then a drive). 3 minutes in one spot, then the spots move again for the rest of the 13 minutes.
holding=1
# Still, Live asks for a low-power fix once a minute, and at balanced power after 2 minutes with none (TrackingEngine
# reconcile); the emulator gives low-power fixes no GPS, so a spot can be up to about 3 minutes old here.
watch_live 180 "Closed, still" 210
holding=0
watch_live 600 "Closed, moving again"

n=$(renewed)
note "liveCheck.renewed on the phone: ${n:-0}"
counters "after 13 minutes closed"
[ "${n:-0}" -ge 2 ] || fail "the tracking service renewed Live only ${n:-0} times in 13 minutes with Waybi closed (its lease is 5 minutes in test builds, #1838)."
note "Live kept going with Waybi closed: past 10 minutes and past several 5-minute leases, renewed each time."

# 2b. No new fix at all (Dec 25): the phone sits still and Android hands over no location, as indoors. No spot is fed
# for 15 minutes. Live's still-here must still come every minute or so: without the in-process timer, nothing woke
# the core once the fixes stopped, and Live went quiet (CI on #1917 and #1698, no alarm wake in 12 minutes).
watch_live 900 "No new fix" 150 off
fi
[ "$LIVE_STAGES" = closed ] && { counters "end"; note "Live with Waybi closed: stages 2 and 2b passed; Doze runs in the live-doze part."; exit 0; }

# 3. Doze, forced (Dec 25: Live went quiet with no new fix once nothing woke the core). A phone lying still with the
# screen off goes into Doze: Android ignores wake locks, holds network back between short windows, and lets an app's
# while-idle alarms fire at most about once every 9 minutes. So a still-here may come up to about 10 minutes apart
# there, and the check allows 11 (660 s). What it can't show: how a real phone's Doze windows fall over hours, or the
# battery cost; the screen also stays on here, so only a phone in a pocket shows the rest.
adb shell dumpsys battery unplug >/dev/null 2>&1 || true
adb shell dumpsys deviceidle force-idle >/dev/null 2>&1 || true
note "Doze forced: $(adb shell dumpsys deviceidle get deep < /dev/null 2>/dev/null | tr -d '\r')."
watch_live 1200 "Doze" 660 off
adb shell dumpsys deviceidle unforce >/dev/null 2>&1 || true
adb shell dumpsys battery reset >/dev/null 2>&1 || true
counters "after Doze"
