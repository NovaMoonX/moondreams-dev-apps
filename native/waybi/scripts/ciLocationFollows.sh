#!/usr/bin/env bash
# Does the phone's fused location follow what the test feeds it? (#2051, Dec 30.) Android's geofences and Waybi's
# fallback request go through the fused provider, and in three power saving probe runs it stayed at the place Maestro's
# setLocation gave at the flow's start (40.6829, -73.9406) while the script fed somewhere else, so no fence was judged.
# This feeds B, 1.1 km north of A, reads the fused provider's last fix, then feeds A and reads it again. Each must be within
# about 100 m of what was fed. Usage: ciLocationFollows.sh [label]. Exit 1, with what it read, when it doesn't follow.
set -uo pipefail
LABEL=${1:-check}
A_LAT=40.680000; B_LAT=40.690000; LON=-73.950000
timeout 15 adb shell appops set com.android.shell android:mock_location allow < /dev/null > /dev/null 2>&1 || true
for prov in gps network; do
  timeout 15 adb shell cmd location providers add-test-provider "$prov" < /dev/null > /dev/null 2>&1 || true
  timeout 15 adb shell cmd location providers set-test-provider-enabled "$prov" true < /dev/null > /dev/null 2>&1 || true
done
feed_at() {
  adb emu geo fix "$LON" "$1" > /dev/null 2>&1 || true
  for prov in gps network; do
    timeout 15 adb shell cmd location providers set-test-provider-location "$prov" --location "$1,$LON" \
      --accuracy "$([ "$prov" = gps ] && echo 5 || echo 30)" < /dev/null > /dev/null 2>&1 || true
  done
}
fused_lat() {
  timeout 20 adb shell dumpsys location < /dev/null 2>/dev/null | sed -n '/fused provider:/,/provider:/p' \
    | grep -m1 -oE 'last location=Location\[[a-z]+ [0-9.-]+' | grep -oE '[0-9.-]+$'
}
ok=yes
# B first, so the phone ends at A, where the flows and the power saving check start.
for want in $B_LAT $A_LAT; do
  end=$(( $(date +%s) + 25 )); got=""
  while [ "$(date +%s)" -lt "$end" ]; do
    feed_at "$want"; sleep 5
    got=$(fused_lat)
    [ -n "$got" ] && awk -v g="$got" -v w="$want" 'BEGIN { d = g - w; exit !(d < 0.001 && d > -0.001) }' && break
  done
  if [ -n "$got" ] && awk -v g="$got" -v w="$want" 'BEGIN { d = g - w; exit !(d < 0.001 && d > -0.001) }'; then
    echo "Phone location ($LABEL): fed $want, the fused provider says $got: follows."
  else
    echo "Phone location ($LABEL): fed $want, the fused provider says ${got:-nothing}: doesn't follow."
    ok=no
  fi
done
[ "$ok" = yes ] && exit 0
timeout 20 adb shell dumpsys location < /dev/null 2>/dev/null | grep -E "provider:|last location=" | head -n 16
exit 1
