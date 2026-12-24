#!/bin/bash
# Throwaway: which way closes an app from Recent apps on CI's emulator. Uses Settings, so no app build is needed.
P=com.android.settings
in_recents() { adb shell dumpsys activity recents < /dev/null | grep -q "A=[0-9]*:$P"; }
openit() { adb shell am start -W -a android.settings.SETTINGS >/dev/null; sleep 3; adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell input keyevent KEYCODE_APP_SWITCH; sleep 3; }
read -r W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' ')
echo "screen $W x $H"
openit; in_recents && echo "before: in recents"
adb shell input swipe $((W / 2)) $((H * 45 / 100)) $((W / 2)) $((H * 3 / 100)) 350; sleep 3; adb shell input keyevent KEYCODE_HOME; sleep 2
in_recents && echo "RESULT adb swipe 350ms: STILL THERE" || echo "RESULT adb swipe 350ms: closed"
openit
(cd tryrecents && maestro test swipe.yaml > /tmp/m.log 2>&1) || { echo "maestro failed"; tail -20 /tmp/m.log; }
sleep 2; adb shell input keyevent KEYCODE_HOME; sleep 2
in_recents && echo "RESULT maestro swipe: STILL THERE" || echo "RESULT maestro swipe: closed"
openit
adb shell input swipe $((W / 2)) $((H * 45 / 100)) $((W / 2)) $((H * 3 / 100)) 100; sleep 3; adb shell input keyevent KEYCODE_HOME; sleep 2
in_recents && echo "RESULT adb fling 100ms: STILL THERE" || echo "RESULT adb fling 100ms: closed"
openit
adb shell input touchscreen swipe $((W / 2)) $((H * 50 / 100)) $((W / 2)) $((H * 10 / 100)) 60; sleep 3; adb shell input keyevent KEYCODE_HOME; sleep 2
in_recents && echo "RESULT touchscreen fling 60ms: STILL THERE" || echo "RESULT touchscreen fling 60ms: closed"
echo "--- recents lines"; adb shell dumpsys activity recents | grep -E "Recent #|A=" | head -10
echo "--- am help, task lines"; adb shell am help 2>&1 | grep -iE "task|stack" | head -40
adb shell am start -W -a android.settings.SETTINGS >/dev/null; sleep 2; adb shell input keyevent KEYCODE_HOME; sleep 1
T=$(adb shell dumpsys activity recents | grep -E "A=[0-9]*:$P" | head -1 | grep -oE '#[0-9]+' | head -1 | tr -d '#')
echo "task id: $T"
adb shell am stack list 2>&1 | head -5
adb shell cmd activity task 2>&1 | head -5
in_recents && echo "before remove: in recents"
for c in "am stack remove $T" "cmd activity remove-task $T" "am task remove $T" "cmd activity stack remove $T"; do
  out=$(adb shell $c 2>&1 | head -3 | tr '\n' ' ')
  sleep 2
  in_recents && r="still there" || r="REMOVED"
  echo "RESULT '$c': $r | $out"
  if ! in_recents; then break; fi
done
