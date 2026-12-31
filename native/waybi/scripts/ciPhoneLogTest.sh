#!/usr/bin/env bash
# Checks scripts/ciPhoneLog.sh on made-up phone logs: how Waybi ended (crashed, not responding, closed for low memory,
# closed with no crash line, or still running, where a stop by the flow itself isn't a close), and that keys and tokens
# never reach the saved log, since the run's files are public.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=ciPhoneLog.sh
. "$here/ciPhoneLog.sh"
fails=0
ends() { # expected, then the log
  local got; got="$(printf '%s\n' "$2" | app_ending)"
  [ "$got" = "$1" ] || { echo "FAIL: expected \"$1\", got \"$got\" for: $2"; fails=$((fails+1)); }
}
A=dev.moondreams.waybi
ends crashed $'E AndroidRuntime: FATAL EXCEPTION: main\nE AndroidRuntime: Process: '"$A"$', PID: 4242\nE AndroidRuntime: java.util.ConcurrentModificationException'
ends crashed $'F libc    : Fatal signal 11 (SIGSEGV), code 1, fault addr 0x0 in tid 4300 (mbgl-render), pid 4242 ('"$A"')'
# Another app's crash, with Waybi only named elsewhere in the log, isn't Waybi's (#2022, Dec 29).
ends running $'E AndroidRuntime: FATAL EXCEPTION: main\nE AndroidRuntime: Process: com.android.systemui, PID: 900\nI ActivityManager: Start proc 4242:'"$A"'/u0a150 for top-activity'
ends "not responding" "E ActivityManager: ANR in $A (dev.moondreams.waybi/.MainActivity)"
ends "closed for low memory" "I lowmemorykiller: Kill '$A' (4242), uid 10150, oom_score_adj 900 to free 180000kB"
ends "closed for low memory" "I lmkd    : Kill '$A' (4242), uid 10150, oom_adj 0 to free 220000kB rss, reason: low watermark"
ends "closed with no crash line" "I ActivityManager: Process $A (pid 4242) has died: fg  TOP"
ends running $'I ActivityManager: Force stopping '"$A"$' appid=10150 user=0: from pid 991\nI ActivityManager: Process '"$A"' (pid 4242) has died: fg  TOP'
ends "closed with no crash line" $'I ActivityManager: Force stopping '"$A"$' appid=10150 user=0: from pid 991\nI ActivityManager: Process '"$A"$' (pid 4242) has died: fg  TOP\nI ActivityManager: Process '"$A"' (pid 4400) has died: fg  TOP'
ends running "I ReactNativeJS: Map ready"
ends running "E AndroidRuntime: FATAL EXCEPTION: main"$'\n'"E AndroidRuntime: Process: com.android.launcher3, PID: 800"
# Keys and tokens never reach the saved log; the app's own lines do.
dirty=$'I ReactNativeJS: config apiKey AIzaSyD-made-up-0123456789abcdefghij\nI ReactNativeJS: auth eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl\nI ReactNativeJS: Authorization: Bearer ya29.a0AfH6SMmadeupvalue\nI ReactNativeJS: token=abcdefgh12345678\nI ReactNativeJS: Map ready for Test Person'
clean="$(printf '%s\n' "$dirty" | phone_log_keep | phone_log_clean)"
for bad in AIzaSy eyJhbGci ya29.a0 abcdefgh12345678; do
  grep -qF "$bad" <<< "$clean" && { echo "FAIL: \"$bad\" reached the saved log"; fails=$((fails+1)); }
done
grep -qF "Map ready for Test Person" <<< "$clean" || { echo "FAIL: the app's own line was dropped"; fails=$((fails+1)); }
[ -z "$(printf 'I chatty  : uid=1000 system_server expire 3 lines\n' | phone_log_keep)" ] || { echo "FAIL: an unrelated line was kept"; fails=$((fails+1)); }
# phone_clock through an adb that does what the real one does: joins its words and hands them to a shell.
adb() { [ "$1" = shell ] && shift && sh -c "$*"; }
clock="$(phone_clock)"
[[ "$clock" =~ ^[0-9]{2}-[0-9]{2}\ [0-9]{2}:[0-9]{2}:[0-9]{2}\.000$ ]] || { echo "FAIL: phone_clock gave \"$clock\", so a failed flow would save the whole phone log"; fails=$((fails+1)); }
unset -f adb
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: how Waybi ended, 11 cases; no key or token in a saved log; the phone clock reads"
