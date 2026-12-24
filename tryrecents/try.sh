#!/bin/bash
# Throwaway: which way closes an app from Recent apps on CI's emulator. Uses Settings, so no app build is needed.
P=com.android.settings
in_recents() { adb shell dumpsys activity recents < /dev/null | grep -q "A=[0-9]*:$P"; }
openit() { adb shell am start -W -a android.settings.SETTINGS >/dev/null; sleep 3; adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell input keyevent KEYCODE_APP_SWITCH; sleep 3; }
read -r W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' ')
echo "screen $W x $H"
echo "--- recents lines"; adb shell dumpsys activity recents | grep -E "Recent #|A=" | head -10
echo "--- am help, task lines"; adb shell am help 2>&1 | grep -iE "task|stack" | head -40
adb shell am start -W -a android.settings.SETTINGS >/dev/null; sleep 2; adb shell input keyevent KEYCODE_HOME; sleep 1; echo "settings pid before: $(adb shell pidof com.android.settings)"; adb logcat -c
T=$(adb shell dumpsys activity recents | grep -E "A=[0-9]*:$P" | head -1 | grep -oE 'Task\{[0-9a-f]+ #[0-9]+' | grep -oE '[0-9]+$')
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
echo "settings pid after: $(adb shell pidof com.android.settings)"
adb logcat -d | grep -iE "remove|removeTask|Killing.*settings|onTaskRemoved" | head -15
