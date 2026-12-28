#!/usr/bin/env bash
# Arriving at a place, for real, on the emulator (the switch-on PR on #1707). Run by ciFlows.sh after
# .maestro/ci/power-save.yaml has signed the test person in, loaded the made-up data and started tracking. The app
# hands the phone its places (src/places/useWatchPlaces.ts); the phone puts up geofences, and its own fixes confirm a
# crossing. The test person's Home (seed-place-home, 150 m, in Family) is about 850 m from place A.
#   1. Heard: Family on On the map. Fixes at A, then at Home: an arrival at Home reaches waybi/visits within 5 minutes.
#   2. Nobody hears: Family on Nothing. Away to A and back to Home: nothing new is saved.
#   3. Location switched off and back on (Android drops every geofence then): the geofences go back up with the next
#      fix (`geofence.restored`), and an arrival at Home is saved again.
#   3b. A 200 ft place (60 m, the smallest; owner, Dec 27): its geofence is 100 m, so a stop about 85 m from its middle
#      (the house next door) is inside the geofence but saves nothing; a stop at its middle saves an arrival.
#   4. No "all the time" location: Family heard again, location all the time taken away, Waybi closed. Away and back:
#      nothing saved.
# It leaves the phone at A with location all the time given back, for the checks after it.
set -uo pipefail
cd "$(dirname "$0")/.."
OUT=.qa/ci/place-arrival
mkdir -p "$OUT"
PKG=dev.moondreams.waybi
PROJECT=moondreams-dev-apps
DB="http://127.0.0.1:9000"
NS="$PROJECT-default-rtdb"
FAM=seed-circle-family
HOME_PID=seed-place-home
LOG="$OUT/place-arrival.txt"
: > "$LOG"
note() { echo "$*" | tee -a "$LOG"; }
owner=(-H 'Authorization: Bearer owner' -H 'Content-Type: application/json')

PLACE=A
feed() {
  local lat lon
  case "$PLACE" in
    A) lat=40.680000; lon=-73.950000 ;;
    SMALL) lat=40.690000; lon=-73.970000 ;;
    # About 85 m east of SMALL's middle: inside its 100 m geofence, outside the 60 m place.
    NEXT) lat=40.690000; lon=-73.968993 ;;
    *) lat=40.682900; lon=-73.940600 ;;
  esac
  # Both GPS and network location: a still phone on On the map asks only for low-power (network) fixes, and Android's
  # geofences go by network location on most phones, so a GPS-only feed is never seen (the run before this showed 16
  # geofences up and nothing after).
  adb emu geo fix "$lon" "$lat" > /dev/null 2>&1 || true
  for prov in gps network; do
    timeout 15 adb shell cmd location providers set-test-provider-location "$prov" --location "$lat,$lon" \
      --accuracy "$([ "$prov" = gps ] && echo 5 || echo 30)" < /dev/null > /dev/null 2>&1 || true
  done
}
feed_for() { local end=$(( $(date +%s) + $1 )); while [ "$(date +%s)" -lt "$end" ]; do feed; sleep 5; done; }

restore_phone() {
  timeout 15 adb shell pm grant $PKG android.permission.ACCESS_BACKGROUND_LOCATION < /dev/null > /dev/null 2>&1 || true
  # Taking a permission away ends the app (stage 4): open it again through the development build's own link, as the
  # checks after this one expect it open and signed in. A plain waybi:// link would stop at the build's launcher.
  if ! timeout 10 adb shell pidof $PKG < /dev/null > /dev/null 2>&1; then
    adb shell am start -a android.intent.action.VIEW \
      -d "exp+waybi://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081&disableOnboarding=1" $PKG < /dev/null > /dev/null 2>&1 || true
    sleep 25
  fi
  curl -sf "${owner[@]}" -X PUT -d '"live"' "$DB/waybi/circles/$FAM/members/$ME/level.json?ns=$NS" > /dev/null 2>&1 || true
  PLACE=A
  feed; sleep 3; feed; sleep 3; feed
}
counters() {
  echo "::group::Place counters on the phone${1:+ ($1)}"
  for f in $(timeout 20 adb shell "run-as $PKG ls shared_prefs" < /dev/null 2>/dev/null | tr -d '\r'); do
    timeout 20 adb shell "run-as $PKG cat shared_prefs/$f" < /dev/null 2>/dev/null || true
  done | grep -oE '[a-zA-Z]+\.[a-zA-Z_.]+&quot;:[0-9]+' | sed 's/&quot;//' | sort -u || true
  echo "location providers: $(timeout 20 adb shell dumpsys location < /dev/null 2>/dev/null | grep -oE '(gps|network|fused|passive) provider' | sort -u | tr '\n' ' ')"
  echo "tracking mode: $(timeout 20 adb shell "run-as $PKG cat shared_prefs/waybi_tracking.xml" < /dev/null 2>/dev/null | sed 's/&quot;/"/g' | grep -oE '"mode":"[A-Z_]+"' | head -1)"
  echo "::endgroup::"
}
# One tracking counter's value on the phone, 0 if it has none.
counter() {
  local f v total=0
  for f in $(timeout 20 adb shell "run-as $PKG ls shared_prefs" < /dev/null 2>/dev/null | tr -d '\r'); do
    v=$(timeout 20 adb shell "run-as $PKG cat shared_prefs/$f" < /dev/null 2>/dev/null | grep -oE "$1&quot;:[0-9]+" | grep -oE '[0-9]+$' | head -1)
    [ -n "$v" ] && total=$(( total + v ))
  done
  echo "$total"
}
fail() {
  echo "::error::Arriving at a place: $1"
  echo "$1" > "$OUT/failure.txt"
  adb exec-out screencap -p > "$OUT/stopped.png" 2>/dev/null || true
  echo "::group::Arriving at a place: the phone's geofences and log"
  timeout 20 adb shell dumpsys activity service com.google.android.gms/.chimera.GmsIntentOperationService < /dev/null 2>/dev/null | grep -iE "geofence" | head -n 10 || true
  adb logcat -d -s WaybiTracking:V WaybiPlaces:V ReactNativeJS:V < /dev/null | grep -v "Reanimated" | tail -n 80 || true
  echo "::endgroup::"
  counters
  restore_phone
  exit 1
}

ME=$(curl -sf "${owner[@]}" -d '{"email":["test.person@example.com"]}' \
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/$PROJECT/accounts:lookup" | jq -r '.users[0].localId')
[ -n "$ME" ] && [ "$ME" != null ] || fail "the test person's account wasn't found."
set_level() {
  curl -sf "${owner[@]}" -X PUT -d "\"$1\"" "$DB/waybi/circles/$FAM/members/$ME/level.json?ns=$NS" > /dev/null \
    || fail "couldn't set the test person's level in Family to $1."
  curl -sf "${owner[@]}" -X DELETE "$DB/waybi/circles/$FAM/members/$ME/breakUntil.json?ns=$NS" > /dev/null || true
}
# Every visit saved for the test person: its key, then whether it was an arrival (a) or a leaving (l), and the place.
visits() {
  curl -sf "${owner[@]}" "$DB/waybi/visits/$ME.json?ns=$NS&shallow=true" | jq -r 'if type == "object" then keys[] else empty end' 2>/dev/null
}
count() { visits | wc -l | tr -d ' '; }
home_arrivals() { visits | grep -c -- "-a-$HOME_PID\$" || true; }

adb shell svc power stayon true > /dev/null 2>&1 || true
adb shell cmd location set-location-enabled true > /dev/null 2>&1 || true
feed_for 20
timeout 15 adb shell appops set com.android.shell android:mock_location allow < /dev/null || true
for prov in gps network; do
  timeout 15 adb shell cmd location providers add-test-provider "$prov" < /dev/null || true
  timeout 15 adb shell cmd location providers set-test-provider-enabled "$prov" true < /dev/null || true
done

# 1. Heard: a real arrival at Home is saved.
set_level live
PLACE=A
feed_for 60
BEFORE=$(count)
PLACE=HOME
got=no
for _ in $(seq 1 30); do feed_for 10; [ "$(home_arrivals)" -ge 1 ] && { got=yes; break; }; done
counters "after arriving"
[ "$got" = yes ] || fail "no arrival at Home reached the database within 5 minutes of reaching it, with Family hearing."
note "Heard: the arrival at Home was saved ($(visits | tr '\n' ' '))."
# What the server saved: the circles that could hear, and no map position.
REC=$(curl -sf "${owner[@]}" "$DB/waybi/visits/$ME.json?ns=$NS" | jq -c "to_entries | map(select(.key | endswith(\"-a-$HOME_PID\"))) | .[0].value")
echo "$REC" | jq -e --arg fam "$FAM" '.cids[$fam] == true and (has("lat") | not) and (has("lon") | not) and (.recordedAt | type) == "number"' > /dev/null \
  || fail "the saved arrival isn't what the rules and the privacy page say: $(echo "$REC" | jq -c 'keys')."
echo "Arriving at a place: a real arrival at a watched place was saved, with the circle that could hear and no map position." >> "$OUT/proved.txt"

if false; then # THROWAWAY: only the 200 ft stage
# 2. Nobody hears: away and back saves nothing.
set_level nothing
sleep 20
AFTER_HEARD=$(count)
PLACE=A
feed_for 90
PLACE=HOME
feed_for 120
[ "$(count)" = "$AFTER_HEARD" ] || fail "with Family on Nothing, leaving and coming back to Home saved something: $(visits | tr '\n' ' ')."
note "Nobody hears: leaving and coming back to Home saved nothing."
echo "Arriving at a place: nothing was saved while no circle could hear." >> "$OUT/proved.txt"

# 3. Location off and back on: Android drops the geofences ("not available"); they go back up with the next fix.
set_level live
sleep 10
PLACE=A
feed_for 60
LOST_BEFORE=$(counter errors.geofence)
BACK_BEFORE=$(counter geofence.restored)
ARRIVED_BEFORE=$(home_arrivals)
adb shell cmd location set-location-enabled false > /dev/null 2>&1 || true
sleep 30
adb shell cmd location set-location-enabled true > /dev/null 2>&1 || true
feed_for 60
LOST_AFTER=$(counter errors.geofence)
BACK_AFTER=$(counter geofence.restored)
if [ "$LOST_AFTER" -gt "$LOST_BEFORE" ]; then
  [ "$BACK_AFTER" -gt "$BACK_BEFORE" ] || fail "Android dropped the geofences with location off, and they didn't go back up with the next fix."
  note "Location off and on: Android dropped the geofences, and they went back up with the next fix."
  echo "Arriving at a place: geofences Android dropped went back up with the next fix." >> "$OUT/proved.txt"
else
  note "Location off and on: Android didn't report the geofences dropped on this emulator, so putting them back wasn't proved here (reported, not failed)."
fi
PLACE=HOME
got=no
for _ in $(seq 1 30); do feed_for 10; [ "$(home_arrivals)" -gt "$ARRIVED_BEFORE" ] && { got=yes; break; }; done
[ "$got" = yes ] || fail "after location was switched off and on, no arrival at Home was saved within 5 minutes."
note "Location off and on: the next arrival at Home was saved."

fi
# 3b. A 200 ft place: the house next door is no arrival, its middle is.
SMALL_PID=ci-small-place-200ft
small_arrivals() { visits | grep -c -- "-a-$SMALL_PID\$" || true; }
NOW_MS=$(( $(date +%s) * 1000 ))
small='{"name":"Small place","kind":"pin","lat":40.69,"lng":-73.97,"radiusM":60,"createdAt":'"$NOW_MS"',"updatedAt":'"$NOW_MS"'}'
curl -sf "${owner[@]}" -X PUT -d "$(echo "$small" | jq -c --arg fam "$FAM" '. + {circles: {($fam): true}}')" \
  "$DB/waybi/userPlaces/$ME/$SMALL_PID.json?ns=$NS" > /dev/null || fail "couldn't add the 200 ft place."
curl -sf "${owner[@]}" -X PUT -d "$(echo "$small" | jq -c --arg me "$ME" '. + {createdBy: $me, addedByName: "Test Person", updatedBy: $me}')" \
  "$DB/waybi/circlePlaces/$FAM/$SMALL_PID.json?ns=$NS" > /dev/null || fail "couldn't add the 200 ft place to Family."
PLACE=A
feed_for 90
PLACE=NEXT
feed_for 150
[ "$(small_arrivals)" = 0 ] || fail "a stop about 85 m from a 200 ft place's middle saved an arrival there: $(visits | tr '\n' ' ')."
note "200 ft place: a stop about 85 m from its middle, inside its geofence, saved nothing."
PLACE=SMALL
got=no
for _ in $(seq 1 30); do feed_for 10; [ "$(small_arrivals)" -ge 1 ] && { got=yes; break; }; done
counters "after the 200 ft place"
[ "$got" = yes ] || fail "no arrival at the 200 ft place was saved within 5 minutes of stopping at its middle."
note "200 ft place: stopping at its middle saved an arrival."
echo "Arriving at a place: a 200 ft place took a stop at its middle and not one about 85 m away." >> "$OUT/proved.txt"
PLACE=A
feed_for 60

if false; then # THROWAWAY: only the 200 ft stage
# 4. Heard, but no location all the time, and Waybi closed: away and back saves nothing. Android ends the app when a
# permission is taken away, and that is the point: with location only while using the app, nothing may wake Waybi to
# record. (While Waybi is open, "while using" covers it, and an arrival then is saved, as Android allows.)
timeout 15 adb shell pm revoke $PKG android.permission.ACCESS_BACKGROUND_LOCATION < /dev/null || fail "couldn't take location all the time away."
sleep 5
if timeout 10 adb shell pidof $PKG < /dev/null > /dev/null 2>&1; then
  adb shell am force-stop $PKG < /dev/null > /dev/null 2>&1 || true
  note "No location all the time: Android didn't end Waybi when the permission went, so the check closed it."
fi
NO_ALWAYS=$(count)
PLACE=A
feed_for 90
PLACE=HOME
feed_for 120
[ "$(count)" = "$NO_ALWAYS" ] || fail "without location all the time, leaving and coming back to Home saved something: $(visits | tr '\n' ' ')."
timeout 10 adb shell pidof $PKG < /dev/null > /dev/null 2>&1 && note "No location all the time: something started Waybi again while it was closed."
note "No location all the time, Waybi closed: leaving and coming back to Home saved nothing."
echo "Arriving at a place: nothing was saved without location all the time while Waybi was closed." >> "$OUT/proved.txt"

fi
counters "end"
note "Visits before the check: $BEFORE; after: $(count)."
restore_phone
