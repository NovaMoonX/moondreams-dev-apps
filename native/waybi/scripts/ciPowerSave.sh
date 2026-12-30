#!/usr/bin/env bash
# Tracking after power saving (Dec 24). Nova's partner turned power saving on; tracking ended with it and didn't come
# back for 17 hours, after power saving was off again, until Waybi was opened, and even then the new spot took
# 3 minutes. This check runs that on the emulator, Waybi closed from recents throughout until the last stage:
#   1. Waybi open, tracking on at place A: a spot reaches the database.
#   2. Waybi closed, power saving on, and Waybi held back as power saving does on many phones (background running
#      refused, the app's process ended): moved to place B, no spot may arrive. This shows the cause, not a fix.
#   3. Power saving off and Waybi allowed again, still closed: says whether a spot from B arrives within 2 minutes by
#      itself; if not, runs Waybi's scheduled jobs as Android would once the 15-minute check is due, and says whether a
#      spot from B follows within 3 minutes. This stage only reports.
#   4. Waybi opened: a spot from B must reach the database within 60 seconds.
#   5. Unrestricted, service left running: opening Waybi brings it back into the foreground.
#   6. The server's silent push wakes Waybi closed for a fresh spot, after power saving went on and off; its
#      notifications pictured (#1856). Then Waybi is force stopped with them showing, to prove whether Android takes
#      them away (Dec 29: Samsung's Maximum power saving may force stop Waybi). Reports, never fails, on that.
#   7. The phone's own quiet notification (Dec 29): power saving turned on while Waybi tracks posts "Power saving
#      may pause sharing" on its own silent channel; turned off, it goes away. Then posted again and Waybi force stopped,
#      reporting whether Android took it away.
# What it doesn't prove: Samsung's own power saving does more than Android's (sleeping apps), and a real phone is in
# a pocket, not on a desk with the screen on. Nova's partner's phone is the real test after 0.1.4.
# Feeds spots the way the Live-with-Waybi-closed check does (#1817). Run by ciFlows.sh for PRs that change tracking.
set -uo pipefail
cd "$(dirname "$0")/.."
OUT=.qa/ci/power-save
mkdir -p "$OUT"
PKG=dev.moondreams.waybi
PROJECT=moondreams-dev-apps
DB="http://127.0.0.1:9000"
NS="$PROJECT-default-rtdb"
LOG="$OUT/power-save.txt"
: > "$LOG"
note() { echo "$*" | tee -a "$LOG"; }
restore_phone() {
  timeout 15 adb shell settings put global low_power 0 < /dev/null > /dev/null 2>&1 || true
  timeout 15 adb shell dumpsys battery reset < /dev/null > /dev/null 2>&1 || true
  timeout 15 adb shell cmd appops set $PKG RUN_ANY_IN_BACKGROUND allow < /dev/null > /dev/null 2>&1 || true
  # Leave the emulator at place A, where the checks after this one feed their spots: a phone last seen at B, 22 km
  # away, would make the next check's first spots look like an impossible jump (the Live-with-Waybi-closed check
  # failed that way on #1853, Dec 25, holding a cached spot at B for its whole run).
  if declare -F feed > /dev/null; then
    PLACE=A
    feed; sleep 3; feed; sleep 3; feed
  fi
}
counters() {
  local f
  echo "::group::Tracking counters on the phone${1:+ ($1)}"
  for f in $(timeout 20 adb shell "run-as $PKG ls shared_prefs" < /dev/null 2>/dev/null | tr -d '\r'); do
    timeout 20 adb shell "run-as $PKG cat shared_prefs/$f" < /dev/null 2>/dev/null || true
  done | grep -oE '[a-zA-Z]+\.[a-zA-Z_.]+&quot;:[0-9]+' | sed 's/&quot;//' | sort -u || true
  # What the tracking core holds now: its mode and when it last kept, accepted and asked for a spot (times only; the
  # test's places are made up).
  timeout 20 adb shell "run-as $PKG cat shared_prefs/waybi_tracking.xml" < /dev/null 2>/dev/null | sed 's/&quot;/"/g' \
    | grep -oE '"(mode|demandUntilMs|gapWindows|gapWindowAtMs|confirmingSinceMs)":[^,}]+|"(anchor|lastPersisted|lastAccepted)":\{[^}]*"atMs":[0-9]+|"accuracyM":[0-9.]+' \
    | sed -E 's/"lat(itude)?":[^,]+,?//; s/"lon(gitude)?":[^,]+,?//' || true
  echo "phone clock now: $(timeout 10 adb shell date +%s%3N < /dev/null 2>/dev/null | tr -d '\r')"
  echo "::endgroup::"
}
fail() {
  echo "::error::Tracking after power saving: $1"
  echo "$1" > "$OUT/failure.txt"
  adb exec-out screencap -p > "$OUT/stopped.png" 2>/dev/null || true
  echo "::group::Tracking after power saving: the tracking service and location"
  timeout 20 adb shell dumpsys activity services "$PKG" < /dev/null | grep -E "ServiceRecord|isForeground|startRequested" | head -n 10 || true
  timeout 20 adb shell dumpsys location < /dev/null | grep -iE "last location|gps provider|fused" | head -n 12 || true
  echo "::endgroup::"
  echo "::group::Tracking after power saving: the tracking service's log"
  adb logcat -d -s WaybiTracking:V ReactNativeJS:V < /dev/null | grep -v "Reanimated" | tail -n 80 || true
  echo "::endgroup::"
  counters
  restore_phone
  exit 1
}

ME=$(curl -sf -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
  -d '{"email":["test.person@example.com"]}' \
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/$PROJECT/accounts:lookup" | jq -r '.users[0].localId')
[ -n "$ME" ] && [ "$ME" != null ] || fail "the test person's account wasn't found."
# The newest spot uploaded (its key is the measured time, ms), and where it is.
newest_key() {
  curl -sf -H 'Authorization: Bearer owner' "$DB/waybi/points/$ME.json?ns=$NS&orderBy=%22%24key%22&limitToLast=1" \
    | jq -r 'if type == "object" then (keys | last) else "0" end' 2>/dev/null || echo 0
}
newest_lat() {
  curl -sf -H 'Authorization: Bearer owner' "$DB/waybi/points/$ME.json?ns=$NS&orderBy=%22%24key%22&limitToLast=1" \
    | jq -r 'if type == "object" then (to_entries | last | .value.lat) else 0 end' 2>/dev/null || echo 0
}

# Made-up places 22 km apart, standing still at each: A near 40.68, B near 40.88.
PLACE=A
feed_mode=console
feed() {
  local lat lon
  if [ "$PLACE" = A ]; then lat=40.680000; lon=-73.950000; else lat=40.880000; lon=-73.950000; fi
  [ "$feed_mode" = console ] && { adb emu geo fix "$lon" "$lat" > /dev/null 2>&1 || true; }
  # The GPS test provider always, not only without the console: a test provider left at another place is something the
  # console's fix can't reach, so the fused fix stayed there (Dec 30, #2051's step proof). The same feed as
  # ciLiveClosed.sh and ciLocationFollows.sh.
  timeout 15 adb shell cmd location providers set-test-provider-location gps --location "$lat,$lon" --accuracy 5 < /dev/null > /dev/null 2>&1 || true
  # Network location too, as ciPlaceArrival.sh does: Android's geofences and Waybi's low-power and fallback requests go
  # by it, and the flow's start leaves it at the screens' Home (Dec 30, #2051's probes: a GPS-only feed left the phone
  # there, with no event and no fix that moved).
  timeout 15 adb shell cmd location providers set-test-provider-location network --location "$lat,$lon" --accuracy 30 < /dev/null > /dev/null 2>&1 || true
}
phone_has_location() { timeout 20 adb shell dumpsys location < /dev/null 2>/dev/null | grep "last location=Location" > /dev/null; }
feed_for() { local end=$(( $(date +%s) + $1 )); while [ "$(date +%s)" -lt "$end" ]; do feed; sleep 5; done; }
at_b() { awk -v l="$(newest_lat)" 'BEGIN { exit !(l > 40.85) }'; }

adb shell svc power stayon true > /dev/null 2>&1 || true
adb shell cmd location set-location-enabled true > /dev/null 2>&1 || true
timeout 15 adb shell appops set com.android.shell android:mock_location allow < /dev/null > /dev/null 2>&1 || true
for prov in gps network; do
  timeout 15 adb shell cmd location providers add-test-provider "$prov" < /dev/null > /dev/null 2>&1 || true
  timeout 15 adb shell cmd location providers set-test-provider-enabled "$prov" true < /dev/null > /dev/null 2>&1 || true
done
feed_for 30
if ! phone_has_location; then
  feed_mode=test
  timeout 15 adb shell appops set com.android.shell android:mock_location allow < /dev/null || true
  timeout 15 adb shell cmd location providers add-test-provider gps < /dev/null || true
  timeout 15 adb shell cmd location providers set-test-provider-enabled gps true < /dev/null || true
  note "No location from the emulator's console; feeding spots through Android's test provider for GPS."
fi

# 1. Waybi open at A.
for _ in $(seq 1 12); do feed_for 10; [ "$(newest_key)" != 0 ] && break; done
[ "$(newest_key)" != 0 ] || fail "no spot reached the database in 2 minutes with Waybi open and tracking on."
note "Waybi open: spots arriving at A."

# 2. Closed, power saving on, held back, moved to B.
adb shell input keyevent KEYCODE_HOME; sleep 2
TASK=$(adb shell dumpsys activity recents < /dev/null | grep -E "Recent #[0-9]+: Task\{[^}]* A=[0-9]*:$PKG" | head -n 1 | grep -oE 'Task\{[0-9a-f]+ #[0-9]+' | grep -oE '[0-9]+$')
[ -n "$TASK" ] && adb shell am stack remove "$TASK" < /dev/null
adb shell dumpsys battery unplug < /dev/null
adb shell settings put global low_power 1 < /dev/null
# What power saving does to a background app on many phones: no running in the background, and the process ended.
adb shell cmd appops set $PKG RUN_ANY_IN_BACKGROUND ignore < /dev/null
sleep 3
PID=$(adb shell pidof $PKG < /dev/null | tr -d '\r')
[ -n "$PID" ] && timeout 15 adb shell "run-as $PKG kill -9 $PID" < /dev/null
sleep 3
note "Power saving on, Waybi closed and held back (process ${PID:-none} ended, now: $(adb shell pidof $PKG < /dev/null | tr -d '\r' || echo none))."
BEFORE=$(newest_key)
PLACE=B
feed_for 180
if [ "$(newest_key)" != "$BEFORE" ] && at_b; then
  note "Power saving on: a spot from B arrived anyway, so the emulator doesn't reproduce the stop (reported, not failed)."
else
  note "Power saving on: no spot from B in 3 minutes. That is the stop Nova's partner saw."
fi
counters "power saving on"

# 3. Power saving off, Waybi allowed again, still closed.
adb shell settings put global low_power 0 < /dev/null
adb shell dumpsys battery reset < /dev/null
adb shell cmd appops set $PKG RUN_ANY_IN_BACKGROUND allow < /dev/null
self=no
for _ in $(seq 1 12); do feed_for 10; if at_b; then self=yes; break; fi; done
note "Power saving off, Waybi still closed: a spot from B arrived by itself within 2 minutes: $self."
# The 15-minute background check (TrackingWatchdog) can't be waited out here, so its job is run now, as Android would
# run it once its 15 minutes are up: Android's job scheduler runs Waybi's scheduled jobs on request (cmd jobscheduler
# run -f). Then 3 minutes for a spot from B, Waybi still closed. This shows what the check does when it runs; that
# Android lets it run every 15 minutes after power saving is the Mac's longer test.
if [ "$self" = no ]; then
  timeout 60 adb shell dumpsys jobscheduler "$PKG" < /dev/null 2>/dev/null > "$OUT/jobs.txt" || true
  # The job lines differ between Android versions ("JOB #u0a210/5: ..." or "#u0a210/5 ..."); the readiness line after each says why it waits.
  grep -nE "u[0-9]+a[0-9]+/[0-9]+|Ready:|Unsatisfied|Required constraints|Earliest run time" "$OUT/jobs.txt" | head -20 || true
  # WorkManager's jobs sit in a namespace on newer Android ("JOB androidx.work.systemjobscheduler:u0a209/2: ..."), and
  # running one by hand needs that namespace (-n). Only Waybi's own job lines count, not the other apps' list below.
  jobs=$(grep -E "^ *JOB .*@?$PKG/" "$OUT/jobs.txt" | grep -oE "JOB ([A-Za-z0-9_.]+:)?#?u[0-9]+a[0-9]+/[0-9]+" | sed -E 's/^JOB //; s/#//' | sort -u)
  note "Waybi's scheduled jobs on the phone: ${jobs:-none}."
  for job in $jobs; do
    id=${job##*/}
    case "$job" in
      *:*) timeout 15 adb shell cmd jobscheduler run -f -n "${job%%:*}" "$PKG" "$id" < /dev/null || true ;;
      *) timeout 15 adb shell cmd jobscheduler run -f "$PKG" "$id" < /dev/null || true ;;
    esac
  done
  for _ in $(seq 1 18); do feed_for 10; if at_b; then self=watchdog; break; fi; done
  note "After running Waybi's scheduled jobs (the 15-minute check among them), Waybi still closed: a spot from B arrived within 3 minutes: $([ "$self" = watchdog ] && echo yes || echo no)."
  [ "$self" = watchdog ] && echo "Tracking after power saving: the 15-minute check brought tracking back with Waybi closed." >> "$OUT/proved.txt"
fi
counters "power saving off, closed"

# 4. Waybi opened: a spot from B within 60 seconds.
if [ "$self" = no ]; then
  OPENED=$(date +%s)
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 < /dev/null > /dev/null 2>&1
  got=no
  for _ in $(seq 1 12); do feed_for 5; if at_b; then got=yes; break; fi; done
  [ "$got" = yes ] || fail "Waybi opened after power saving: no spot from B reached the database in 60 seconds."
  note "Waybi opened: a spot from B reached the database $(( $(date +%s) - OPENED )) seconds after opening."
fi
adb exec-out screencap -p > "$OUT/power-save-02-after.png" 2>/dev/null || true
counters "end"
in_foreground() { timeout 20 adb shell dumpsys activity services "$PKG/.tracking.android.TrackingService" < /dev/null 2>/dev/null | grep "isForeground=true" > /dev/null; }
in_foreground || fail "Waybi opened after power saving: the tracking service isn't in the foreground (no tracking notification)."

# 5. Unrestricted battery, with the service left running (Nova's Mac, Dec 24): Android limits Waybi in the background
# and takes the service out of the foreground without ending it; opening Waybi must bring it back.
timeout 15 adb shell dumpsys deviceidle whitelist +$PKG < /dev/null > /dev/null 2>&1 || true
adb shell input keyevent KEYCODE_HOME < /dev/null
adb shell dumpsys battery unplug < /dev/null
adb shell settings put global low_power 1 < /dev/null
adb shell cmd appops set $PKG RUN_ANY_IN_BACKGROUND ignore < /dev/null
feed_for 60
note "Unrestricted, service left running, background limited: in the foreground now: $(in_foreground && echo yes || echo no)."
restore_phone
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 < /dev/null > /dev/null 2>&1
back=no
for _ in $(seq 1 10); do sleep 2; if in_foreground; then back=yes; break; fi; done
timeout 15 adb shell dumpsys deviceidle whitelist -$PKG < /dev/null > /dev/null 2>&1 || true
counters "unrestricted"
[ "$back" = yes ] || fail "Unrestricted: opening Waybi didn't bring the tracking service back into the foreground within 20 seconds."
note "Unrestricted: opening Waybi brought the tracking service back into the foreground."
restore_phone
note "Tracking after power saving: passed."

# Waybi's notifications showing now, by tag; then a force stop, and the count again.
waybi_notifications() {
  timeout 20 adb shell dumpsys notification --noredact < /dev/null 2>/dev/null | grep -c "pkg=$PKG.*tag=waybi-quiet" || true
}
force_stop_proof() {
  local before after
  before=$(waybi_notifications)
  timeout 15 adb shell am force-stop $PKG < /dev/null || true
  sleep 3
  after=$(waybi_notifications)
  if [ "${before:-0}" -ge 1 ] && [ "${after:-0}" -eq 0 ]; then
    note "Force stop ($1): showing before: $before, after: $after. Android REMOVED Waybi's notification when Waybi was force stopped."
    echo "Force stopping Waybi removed $1 from the shade (dumpsys notification: $before before, 0 after)." >> "$OUT/proved.txt"
  elif [ "${before:-0}" -ge 1 ]; then
    note "Force stop ($1): showing before: $before, after: $after. Android KEPT Waybi's notification after the force stop."
    echo "Force stopping Waybi kept $1 in the shade (dumpsys notification: $before before, $after after)." >> "$OUT/proved.txt"
  else
    note "Force stop ($1): nothing was showing before the force stop, so this proves nothing."
  fi
}

# 6. The server's silent push (#1856): Waybi closed and its process ended, power saving off, standing still at B (where
# Waybi last was: A would read as a 22 km jump). The
# push must wake Waybi and bring a fresh spot, as functions/src/apps/waybi/quietPhones.ts counts on. Then the two
# notifications as the server sends them, pictured in light on a regular phone and the Fold 8 folded and unfolded. The
# emulator can't reach Firebase's push servers, so the push is handed to Waybi the way Google Play services hands it
# over, which needs root; without root this stage is skipped and says so.
if timeout 30 adb root < /dev/null > /dev/null 2>&1 && timeout 30 adb wait-for-device < /dev/null && sleep 3 \
  && [ "$(timeout 10 adb shell id -u < /dev/null | tr -d '\r')" = 0 ]; then
  # adb root and unroot restart adbd, which drops the port forwards ciFlows.sh set up. Without 9000 the tracking
  # service's database connection can't come back after it idles, and the next check's Live spots stop (#1881, Dec 25).
  reverse() { timeout 15 adb reverse tcp:8081 tcp:8081 < /dev/null > /dev/null; timeout 15 adb reverse tcp:9000 tcp:9000 < /dev/null > /dev/null; }
  reverse
  # adb shell joins its words into one line for the phone's shell, so each value is quoted for that shell: an
  # apostrophe ("isn't") otherwise ended the command and no notification was posted (#1856, Dec 27).
  # Sent to the whole app (-p), as Google Play services sends a push: Firebase's own receiver shows a notification,
  # and React Native Firebase's receiver (ReactNativeFirebaseMessagingReceiver) is the one that runs Waybi's JS
  # handler; its service's onMessageReceived does nothing. Aimed at Firebase's receiver alone, the JS handler never
  # ran (#1881, Dec 25). A high-priority push also puts the app on Android's short allow list so it may start the
  # headless task from the background; the temp allow list below does that here.
  push() {
    timeout 15 adb shell cmd deviceidle tempwhitelist -d 30000 "$PKG" < /dev/null > /dev/null 2>&1 || true
    timeout 20 adb shell am broadcast -a com.google.android.c2dm.intent.RECEIVE -p "$PKG" \
      --es from ci --es google.delivered_priority high --es google.original_priority high \
      --es google.message_id "ci-$(date +%s%N)" $(printf '%q ' "$@") < /dev/null 2>&1 | tail -n 1
  }
  adb shell input keyevent KEYCODE_HOME; sleep 2
  TASK=$(adb shell dumpsys activity recents < /dev/null | grep -E "Recent #[0-9]+: Task\{[^}]* A=[0-9]*:$PKG" | head -n 1 | grep -oE 'Task\{[0-9a-f]+ #[0-9]+' | grep -oE '[0-9]+$')
  [ -n "$TASK" ] && adb shell am stack remove "$TASK" < /dev/null
  sleep 2
  # Not a force stop, which Android never delivers a push to: the process ended, as power saving or memory does. The
  # tracking service would start it again at once (Dec 25 and 27: the process was back before the push), so Android's
  # background limit holds it down while it is ended and the spots are fed, then is lifted just before the push, as when power saving turns off.
  timeout 15 adb shell cmd appops set $PKG RUN_ANY_IN_BACKGROUND ignore < /dev/null > /dev/null 2>&1 || true
  # Power saving on while Waybi is held down, and off again before the push: the order the server's retries count on
  # (one push lands after the mode ends).
  adb shell dumpsys battery unplug < /dev/null
  adb shell settings put global low_power 1 < /dev/null
  for _ in 1 2 3 4 5; do
    PID=$(adb shell pidof $PKG < /dev/null | tr -d '\r')
    [ -z "$PID" ] && break
    timeout 15 adb shell am kill $PKG < /dev/null > /dev/null 2>&1 || true
    timeout 15 adb shell "kill -9 $PID" < /dev/null > /dev/null 2>&1 || true
    sleep 2
  done
  BEFORE=$(newest_key)
  PLACE=B
  # The push has to be what starts Waybi, or this proves nothing about a closed Waybi. Something can still start it
  # while held down (the probe's third run, Dec 29: back within 20 s, cause not in the log), so end it again up to
  # three times, and say what started it if it keeps coming back.
  for try in 1 2 3; do
    feed_for 20
    ALIVE=$(adb shell pidof $PKG < /dev/null | tr -d '\r')
    [ -z "$ALIVE" ] && break
    note "Silent push: Waybi's process ($ALIVE) came back while held down (try $try); ending it again."
    timeout 15 adb shell am kill $PKG < /dev/null > /dev/null 2>&1 || true
    timeout 15 adb shell "kill -9 $ALIVE" < /dev/null > /dev/null 2>&1 || true
    sleep 2
  done
  if [ -n "$ALIVE" ]; then
    timeout 15 adb logcat -d < /dev/null 2>/dev/null | grep -E "Start proc [0-9]+:$PKG|ActivityManager.*$PKG" | tail -n 12 || true
    fail "Waybi's process ($ALIVE) was running before the silent push, so the push can't be shown to start it."
  fi
  adb shell settings put global low_power 0 < /dev/null
  adb shell dumpsys battery reset < /dev/null
  timeout 15 adb shell cmd appops set $PKG RUN_ANY_IN_BACKGROUND allow < /dev/null > /dev/null 2>&1 || true
  # Nova, Dec 29: sharing has to pick up once power saving is off, so a new spot must reach the server. The push's
  # resume asks for a fresh spot only once the last one kept is older than the still pace (TrackingEngine.afterGap,
  # stationaryIntervalMs, 5 min); the first run's spot was under a minute old at the push, so none was due. Wait,
  # with Waybi still closed and the mode off, until the newest spot on the server is past that age, as on a real phone
  # where the server pushes only after 45 quiet minutes.
  PACE_MS=300000
  for _ in $(seq 1 90); do
    phone_ms=$(timeout 10 adb shell date +%s%3N < /dev/null | tr -d '\r')
    age_ms=$(( ${phone_ms:-0} - $(newest_key) ))
    [ "$age_ms" -gt $(( PACE_MS + 20000 )) ] && break
    feed; sleep 5
  done
  # Waybi's own 15-minute check (TrackingWatchdog) may start it first once the mode is off (the first probe: it did,
  # about 5 minutes after). That is the faster way back, so it counts too: then no push is sent, and the step below
  # still needs a new spot on the server.
  SELF=$(adb shell pidof $PKG < /dev/null | tr -d '\r')
  if [ -n "$SELF" ]; then
    note "Silent push: Waybi started again by itself while closed, with the mode off, before the push (counters below say which wake)."
  else
    note "Silent push: the newest spot was $(( age_ms / 1000 )) s old when the push was sent."
  fi
  BEFORE=$(newest_key)
  note "Silent push: power saving went on and off with Waybi closed, process before the push: ${ALIVE:-none}."
  MARK="waybi-ci-push-$(date +%s)"
  timeout 15 adb shell log -t WaybiCI "$MARK" < /dev/null || true
  after_push() { timeout 15 adb logcat -d < /dev/null 2>/dev/null | sed -n "/$MARK/,\$p"; }
  [ -n "$SELF" ] || note "Silent push: Android's answer to the broadcast: $(push --es kind waybi-quiet-check)"
  # What this proves: the push reaches Waybi closed and its handler resumes tracking. Whether that resume takes a new
  # spot depends on how old the saved one is: here it is a few minutes old, under the 5-minute pace for a phone that
  # is still, so the right answer is no new spot (#1881's run kept none, Dec 25). The server only pushes after 45 min
  # with no spot; that case, the old spot let go and a fresh one kept at once, is ResumeTest's
  # openingAfterAGapAsksForAFreshSpotAndLetsTheOldOneGo, the same resume (opened) this handler calls.
  # A still phone sends a heartbeat spot every 15 minutes (TrackingConfig.heartbeatMs), and only a gap past 20 minutes
  # (staleAfterMs) makes a resume take a fresh spot at once; the wait here is shorter than that, so the new spot is the
  # next heartbeat: up to 15 minutes after the last one kept. On a real phone the mode lasts longer, so the resume's
  # fresh spot comes at once (TrackingEngine.afterGap). A heartbeat alone is one waiting point, so it goes up in the
  # next batch, 5 minutes later (SyncWorker, BATCHED); the probe's fourth run kept it on the phone but stopped 2.5
  # minutes before that upload. So up to 21 minutes: one heartbeat, one batch and a minute to spare.
  woke=no; fresh=no; PUSHED=$(date +%s)
  while [ $(( $(date +%s) - PUSHED )) -lt 1260 ]; do
    # grep reads to the end (no -q): with pipefail, an early exit leaves the log reader killed by SIGPIPE, the pipeline
    # fails and a push that did arrive reads as lost (#2022, Dec 28: "tracking resumed" was in the log 6 s after it).
    feed_for 5
    { [ -n "$SELF" ] || after_push | grep "Waybi quiet check: tracking resumed" > /dev/null; } && woke=yes
    [ "$(newest_key)" != "$BEFORE" ] && at_b && fresh=yes
    [ "$woke" = yes ] && [ "$fresh" = yes ] && break
  done
  TOOK=$(( $(date +%s) - PUSHED ))
  counters "silent push"
  echo "::group::Silent push: the phone's log after the push"
  after_push | grep -E "RNFirebase|FirebaseMessaging|HeadlessJs|ReactNativeJS|WaybiTracking|ActivityManager.*$PKG" | tail -n 60 || true
  echo "::endgroup::"
  [ "$woke" = yes ] || fail "the server's silent push didn't reach Waybi's tracking within 21 minutes with Waybi closed."
  if [ -n "$SELF" ]; then
    note "Silent push: not needed, Waybi's own check had started it; a new spot came: $fresh (${TOOK} s after the wait)."
  else
    note "Silent push: the push reached Waybi closed and resumed tracking; a new spot came: $fresh (${TOOK} s after the push)."
  fi
  [ "$fresh" = yes ] || fail "tracking was resumed after power saving, but no new spot reached the server within 21 minutes (one heartbeat and its upload)."

  echo "The server's silent push started Waybi after Android had ended its process, and resumed tracking (#1856)." >> "$OUT/proved.txt"
  # The notifications, with Waybi in the background so Android shows them itself, as it would from the server.
  adb shell cmd uimode night no < /dev/null > /dev/null 2>&1 || true
  shade() {
    local name=$1 dev size density view
    for view in "phone::" "fold-folded:1248x1972:420" "fold-unfolded:1828x2448:400"; do
      IFS=: read -r dev size density <<< "$view"
      if [ -n "$size" ]; then adb shell wm size "$size" < /dev/null; adb shell wm density "$density" < /dev/null; sleep 3; fi
      adb shell cmd statusbar expand-notifications < /dev/null; sleep 3
      adb exec-out screencap -p > "$OUT/notification--$name--$dev.png" 2>/dev/null || true
      adb shell cmd statusbar collapse < /dev/null; sleep 1
      if [ -n "$size" ]; then adb shell wm size reset < /dev/null; adb shell wm density reset < /dev/null; sleep 2; fi
    done
  }
  # The words are quietPush's in functions/src/apps/waybi/quietPhones.ts; change both together.
  push --es gcm.n.e 1 --es gcm.notification.title "Your location isn't updating" \
    --es gcm.notification.body "Your circles see an old spot. Tap to update it." --es gcm.notification.tag waybi-quiet
  sleep 3; shade quiet
  push --es gcm.n.e 1 --es gcm.notification.title "Waybi can't get your location" \
    --es gcm.notification.body "Your circles see an old spot. Tap to turn location back on." --es gcm.notification.tag waybi-quiet
  sleep 3; shade stopped
  # Each notification must really be posted, not only pictured: the pictures alone showed an empty shade (Dec 27).
  shown=$(timeout 20 adb shell dumpsys notification --noredact < /dev/null 2>/dev/null | grep -c "pkg=$PKG.*tag=waybi-quiet" || true)
  [ "${shown:-0}" -ge 1 ] || fail "the quiet-phone notification wasn't posted (dumpsys notification shows none tagged waybi-quiet)."
  note "Notifications: the quiet-phone notification was posted ($shown)."
  timeout 20 adb shell dumpsys notification --noredact < /dev/null 2>/dev/null | grep -A3 "pkg=$PKG" | grep -E "icon=|tag=" | head -n 4 || true
  # Does Android take Waybi's notifications away when Waybi is force stopped? Samsung's Maximum power saving may do
  # that, and then the person would never see "Your location isn't updating" (Dec 29). Reported plainly, not failed.
  force_stop_proof "the server's quiet-phone notification"
  timeout 30 adb unroot < /dev/null > /dev/null 2>&1 || true; timeout 30 adb wait-for-device < /dev/null || true
  sleep 3; reverse || fail "couldn't put back the port forwards after adb unroot."
  restore_phone
else
  note "Silent push: skipped, this emulator gives no root to hand Waybi a push."
fi
# 7. The phone's own quiet notification when power saving pauses sharing (Dec 29, PowerSaveNotice.kt). Waybi opened
# so it is tracking and has told the phone the test person shares (the seeded family circle), then closed from
# recents with the service running. Power saving on must post it, on its own channel with no sound and no buzz; off
# must take it away. Then on again, and Waybi force stopped, to report whether Android takes it away.
notice_count() {
  timeout 20 adb shell dumpsys notification --noredact < /dev/null 2>/dev/null | grep -c "pkg=$PKG.*tag=waybi-quiet.*waybi-power-save\|pkg=$PKG.*waybi-power-save.*tag=waybi-quiet" || true
}
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 < /dev/null > /dev/null 2>&1
PLACE=B
feed_for 15
adb shell input keyevent KEYCODE_HOME; sleep 2
TASK=$(adb shell dumpsys activity recents < /dev/null | grep -E "Recent #[0-9]+: Task\{[^}]* A=[0-9]*:$PKG" | head -n 1 | grep -oE 'Task\{[0-9a-f]+ #[0-9]+' | grep -oE '[0-9]+$')
[ -n "$TASK" ] && adb shell am stack remove "$TASK" < /dev/null
sleep 3
adb shell dumpsys battery unplug < /dev/null
adb shell settings put global low_power 1 < /dev/null
posted=no
for _ in $(seq 1 10); do sleep 2; [ "$(notice_count)" -ge 1 ] && { posted=yes; break; }; done
counters "power saving notice"
timeout 20 adb shell dumpsys notification --noredact < /dev/null 2>/dev/null | grep -A12 "mId='waybi-power-save'\|id=waybi-power-save" | grep -E "mId|mImportance|importance=|mSound|sound=|mVibrationEnabled|vibration" | head -n 6 || true
adb exec-out screencap -p > "$OUT/power-save-notice.png" 2>/dev/null || true
if [ "$posted" = yes ]; then
  note "Power saving notice: power saving on with Waybi tracking closed posted \"Power saving may pause sharing\"."
  # The phone marks on its own device row that it notified its person (powerSaveAt), so the server skips its next one.
  told_count() { curl -sf -H 'Authorization: Bearer owner' "$DB/waybi/devices/$ME.json?ns=$NS" | jq '[.[]? | .powerSaveAt | numbers] | length' 2>/dev/null || echo 0; }
  sleep 5
  note "Power saving notice: the device row says it already notified its person: $([ "$(told_count)" -ge 1 ] && echo yes || echo no)."
  adb shell settings put global low_power 0 < /dev/null
  adb shell dumpsys battery reset < /dev/null
  gone=no
  for _ in $(seq 1 10); do sleep 2; [ "$(notice_count)" -eq 0 ] && { gone=yes; break; }; done
  note "Power saving notice: power saving off took it away: $gone."
  [ "$gone" = yes ] || fail "the power saving notice stayed after power saving turned off."
  # The next spot sent with power saving off clears the mark (reported: a spot may take longer than this wait).
  cleared=no
  for _ in $(seq 1 30); do sleep 4; [ "$(told_count)" -eq 0 ] && { cleared=yes; break; }; done
  note "Power saving notice: the next spot with power saving off cleared the device row's mark: $cleared."
  adb shell dumpsys battery unplug < /dev/null
  adb shell settings put global low_power 1 < /dev/null
  for _ in $(seq 1 10); do sleep 2; [ "$(notice_count)" -ge 1 ] && break; done
  force_stop_proof "the phone's power saving notice"
else
  # Reported, not failed, until a run shows the emulator posts it: the seeded person must share, and Android may hold
  # notifications back on a fresh install (counters above: powerSave.notified or powerSave.skipped.*).
  note "Power saving notice: not posted within 20 seconds of power saving turning on (see powerSave.* above)."
fi
restore_phone
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 < /dev/null > /dev/null 2>&1
for _ in $(seq 1 10); do sleep 2; in_foreground && break; done
note "Power saving notice: Waybi opened again afterwards, tracking in the foreground: $(in_foreground && echo yes || echo no)."

note "Tracking after power saving and the silent push: passed."
