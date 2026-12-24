#!/bin/bash
# Throwaway: does "am stack remove <task>" kill a normal app's process the way a swipe from recents does?
for p in com.google.android.deskclock com.android.deskclock com.android.contacts com.google.android.contacts com.android.calendar com.google.android.calculator com.android.camera2; do
  adb shell pm path $p >/dev/null 2>&1 && P=$p && break
done
echo "app: $P"
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 4
adb shell input keyevent KEYCODE_HOME; sleep 2
echo "pid before: $(adb shell pidof $P)"
T=$(adb shell dumpsys activity recents | grep -E "A=[0-9]*:$P" | head -1 | grep -oE 'Task\{[0-9a-f]+ #[0-9]+' | grep -oE '[0-9]+$')
echo "task: $T"
adb logcat -c
adb shell am stack remove $T; sleep 3
adb shell dumpsys activity recents | grep -q "A=[0-9]*:$P" && echo "RESULT recents: still there" || echo "RESULT recents: removed"
echo "RESULT pid after: '$(adb shell pidof $P)'"
adb logcat -d | grep -iE "kill|remove-?task|remove-root|$P" | grep -v "assets removed" | head -20
