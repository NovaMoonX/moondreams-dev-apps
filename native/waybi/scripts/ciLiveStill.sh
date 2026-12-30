#!/usr/bin/env bash
# Throwaway probe (#2022, Dec 30): does Live's still-here come every minute on a fresh phone with Waybi open and the
# phone still? SHAPE picks the case:
#   fed    the location is fed every 10 s (console, GPS and network test providers) at one spot, not moving
#   none   one spot is fed at the start, then no new location at all
#   repro  tonight's failing case: Maestro's setLocation ran, then only the GPS test provider is fed, moving
# Each shape: 6 minutes with Waybi open on the map, 3 with the screen off, 3 with Waybi in the background (Home).
# Every 20 s it notes how old the Live record is and what a viewer would see (Live still: 90 s window, liveDot.ts).
# It fails when, after the first 2 minutes, a viewer would have seen Live go stale. The tracking service's probe log
# lines (each event, planned wake, timer wake and Live write) are printed at the end.
set -uo pipefail
cd "$(dirname "$0")/.."
SHAPE=${SHAPE:-fed}
OUT=.qa/ci/live-still; mkdir -p "$OUT"
PKG=dev.moondreams.waybi
PROJECT=moondreams-dev-apps
DB="http://127.0.0.1:9000"; NS="$PROJECT-default-rtdb"
ME=$(curl -sf -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
  -d '{"email":["test.person@example.com"]}' \
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/$PROJECT/accounts:lookup" | jq -r '.users[0].localId')
LAT=40.680000; LON=-73.950000; step=0
host_ms() { echo $(( $(date +%s) * 1000 )); }
stream() { curl -sf -H 'Authorization: Bearer owner' "$DB/waybi/stream/$ME.json?ns=$NS"; }
feed_full() {
  adb emu geo fix "$LON" "$LAT" > /dev/null 2>&1 || true
  for prov in gps network; do
    timeout 15 adb shell cmd location providers set-test-provider-location "$prov" --location "$LAT,$LON" \
      --accuracy "$([ "$prov" = gps ] && echo 5 || echo 30)" < /dev/null > /dev/null 2>&1 || true
  done
}
feed_repro() {
  local lat lon
  lat=$(awk -v s="$step" 'BEGIN { printf "%.6f", 40.6800 + s * 0.00008 }')
  lon=$(awk -v s="$step" 'BEGIN { printf "%.6f", -73.9500 + s * 0.00010 }')
  timeout 15 adb shell cmd location providers set-test-provider-location gps --location "$lat,$lon" --accuracy 5 < /dev/null > /dev/null 2>&1 || true
  step=$((step + 1))
}
feed() { case "$SHAPE" in fed) feed_full ;; repro) feed_repro ;; none) : ;; esac; }

echo "Live still-here probe, shape $SHAPE, account $ME."
adb logcat -d -s WaybiTracking:I > "$OUT/probe-$SHAPE.log" 2>/dev/null < /dev/null
adb logcat -T 1 -s WaybiTracking:I >> "$OUT/probe-$SHAPE.log" 2>/dev/null < /dev/null &
LOGCAT_PID=$!
trap 'kill $LOGCAT_PID 2>/dev/null || true' EXIT
if [ "$SHAPE" = repro ]; then
  timeout 15 adb shell cmd location providers add-test-provider gps < /dev/null > /dev/null 2>&1 || true
  timeout 15 adb shell cmd location providers set-test-provider-enabled gps true < /dev/null > /dev/null 2>&1 || true
else
  # ciFlows.sh checked that the fused location follows the feed before the flow, and left it at this spot.
  feed_full
fi
adb shell svc power stayon true > /dev/null 2>&1 || true
adb shell input keyevent KEYCODE_WAKEUP > /dev/null 2>&1 || true
start=$(date +%s); worst=0; stale_at=""; stage="open"
while :; do
  el=$(( $(date +%s) - start ))
  [ "$el" -ge 720 ] && break
  if [ "$el" -ge 360 ] && [ "$stage" = open ]; then
    stage="screen off"; adb shell svc power stayon false > /dev/null 2>&1; adb shell input keyevent KEYCODE_SLEEP > /dev/null 2>&1 || true
    echo "$(date -u +%H:%M:%S) screen off"
  fi
  if [ "$el" -ge 540 ] && [ "$stage" = "screen off" ]; then
    stage="background"; adb shell input keyevent KEYCODE_WAKEUP > /dev/null 2>&1; adb shell svc power stayon true > /dev/null 2>&1
    adb shell input keyevent KEYCODE_HOME > /dev/null 2>&1 || true
    echo "$(date -u +%H:%M:%S) Waybi in the background (Home)"
  fi
  feed
  rec=$(stream); at=$(echo "$rec" | jq -r '.updatedAt // 0' 2>/dev/null || echo 0); mv=$(echo "$rec" | jq -r '.moving // "?"' 2>/dev/null)
  age=$(( ($(host_ms) - ${at:-0}) / 1000 ))
  if [ "${at:-0}" = 0 ]; then seen="no Live record"; elif [ "$age" -le 90 ]; then seen="Live, fresh"; else seen="stale (past Live's 90 s)"; fi
  echo "$(date -u +%H:%M:%S) +${el}s [$stage] Live record ${age}s old, moving=$mv: a viewer sees $seen"
  if [ "$el" -ge 120 ]; then
    [ "$age" -gt "$worst" ] && worst=$age
    [ "$age" -gt 90 ] && [ -z "$stale_at" ] && stale_at="+${el}s ($stage)"
  fi
  sleep 20
done
echo "::group::Tracking service probe log ($SHAPE)"
grep "probe" "$OUT/probe-$SHAPE.log" | cut -c1-400 | tail -n 500
echo "::endgroup::"
echo "::group::Tracking counters ($SHAPE)"
for f in $(timeout 20 adb shell "run-as $PKG ls shared_prefs" < /dev/null 2>/dev/null | tr -d '\r'); do
  timeout 20 adb shell "run-as $PKG cat shared_prefs/$f" < /dev/null 2>/dev/null || true
done | grep -oE '[a-zA-Z]+\.[a-zA-Z]+&quot;:[0-9]+' | sed 's/&quot;//' | sort -u
echo "::endgroup::"
if [ -n "$stale_at" ]; then
  echo "::error::Live still-here probe ($SHAPE): a viewer would have seen Live go stale from $stale_at; the oldest record was ${worst}s."
  exit 1
fi
echo "Live still-here probe ($SHAPE): passed, the Live record was never more than ${worst}s old after the first 2 minutes."
