#!/usr/bin/env bash
# Test only (#1918): see .github/workflows/waybi-probe-back-to-map.yml.
set -uo pipefail
APP=dev.moondreams.waybi
OUT="$(pwd)/.qa/probe"; mkdir -p "$OUT"
URL="http://127.0.0.1:9000/.json?ns=moondreams-dev-apps-default-rtdb"
adb wait-for-device
adb install -r android/app/build/outputs/apk/debug/app-debug.apk || exit 1
adb reverse tcp:8081 tcp:8081; adb reverse tcp:9000 tcp:9000
adb shell settings put global hide_error_dialogs 1 || true
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1 || true
adb logcat -G 16M || true
sleep 15
# The unfolded Fold 8, as in ciFlows.sh.
adb shell wm size 1828x2448; adb shell wm density 400
adb shell wm size | grep -q "Override size: 1828x2448" || { echo "::error::The phone did not switch to the unfolded Fold 8."; exit 1; }
closed=0; other=0; clean=0; tried=0
for n in $(seq 1 "$STARTS"); do
  if [ $(( ($(date +%s) - STARTED) / 60 )) -ge $(( LIMIT_MINUTES - 6 )) ]; then echo "Out of time before start $n."; break; fi
  tried=$n
  if [ "$n" -eq 2 ]; then curl -sf -H 'Authorization: Bearer owner' "$URL" -o "$OUT/db.json" || echo "::warning::Couldn't save the test data."
  elif [ "$n" -gt 2 ] && [ -s "$OUT/db.json" ]; then
    curl -sf -X PUT -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' --data-binary "@$OUT/db.json" "$URL" -o /dev/null || echo "::warning::Couldn't put the test data back."
  fi
  adb logcat -b all -c || true
  t0=$(date +%s)
  (cd .maestro/ci && timeout -k 20 300 maestro test -e VARIANT="$VARIANT" --test-output-dir "$OUT/$n" probe-back-to-map.yaml > "$OUT/$n.log" 2>&1); rc=$?
  pid=$(adb shell pidof $APP | tr -d '\r')
  adb logcat -d -b events > "$OUT/$n-events.txt" 2>/dev/null
  # Maestro's own "clear data" and "from pid" stops are expected; anything else that ended Waybi is not.
  died=$(grep -E "am_(crash|anr|kill|proc_died)" "$OUT/$n-events.txt" | grep "$APP" | grep -vE "due to clear data|due to from pid|am_proc_died" || true)
  if [ -z "$pid" ] || [ -n "$died" ]; then
    closed=$((closed + 1)); echo "RESULT $n: CLOSED (flow $rc, $(( $(date +%s) - t0 ))s)"
    echo "::group::Start $n: flow"; cat "$OUT/$n.log"; echo "::endgroup::"
    echo "::group::Start $n: why Android closed it"
    grep -E "am_|wm_(finish_activity|on_destroy_called|task_to_back)" "$OUT/$n-events.txt" | grep -E "moondreams|low_memory" | tail -n 40
    adb logcat -d -b crash | tail -n 200
    adb logcat -d | grep -iE "lowmemorykiller|lmkd|Killing [0-9]+:$APP|$APP.* (has died|exited)|Force finishing|FATAL|Fatal signal|libc  |DEBUG  " | tail -n 150
    adb shell dumpsys activity exit-info $APP | head -n 60
    echo "::endgroup::"
    echo "::group::Start $n: the last of the phone's log"; adb logcat -d | tail -n 500 | cut -c1-300; echo "::endgroup::"
  elif [ "$rc" -ne 0 ]; then
    other=$((other + 1)); echo "RESULT $n: flow failed, Waybi still open (flow $rc, $(( $(date +%s) - t0 ))s)"
    echo "::group::Start $n: flow"; cat "$OUT/$n.log"; echo "::endgroup::"
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/ui.xml | grep -o 'text="[^"]*"\|resource-id="[^"]*"' | grep -v '=""' | head -40
  else
    clean=$((clean + 1)); echo "RESULT $n: stayed open ($(( $(date +%s) - t0 ))s)"
    [ "$n" -eq 1 ] && { echo "::group::Start 1: flow"; cat "$OUT/$n.log"; echo "::endgroup::"; }
  fi
done
echo "TOTAL $VARIANT: $tried starts, $clean stayed open, $closed closed, $other failed another way."
{ echo "### $VARIANT"; echo "$tried starts, $clean stayed open, $closed closed, $other failed another way."; } >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
[ "$closed" -eq 0 ] && [ "$other" -eq 0 ] && [ "$tried" -eq "$STARTS" ]
