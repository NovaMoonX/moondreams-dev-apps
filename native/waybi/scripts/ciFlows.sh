#!/usr/bin/env bash
# Runs inside the Android emulator step of .github/workflows/mobile-qa.yml: installs the development build, points it
# at Metro, and runs the Maestro smoke flow. Screenshots and the log land in .qa/ci/ for the run's artifact.
# The app reaches the Firebase emulators at 10.0.2.2 (the runner) by itself (src/lib/firebase/emulators.ts).
set -euo pipefail
OUT=.qa/ci
mkdir -p "$OUT"
adb wait-for-device
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8081 tcp:8081
# A busy emulator just after boot can show "Pixel Launcher isn't responding" over everything (run 10 of #1652). Hide
# Android's crash and not-responding dialogs, and give the launcher a moment to settle before the first flow.
adb shell settings put global hide_error_dialogs 1 || true
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1 || true
sleep 15
cd .maestro/ci
status=0
maestro test smoke.yaml --format junit --output "../../$OUT/report.xml" --test-output-dir "../../$OUT" > "../../$OUT/maestro.log" 2>&1 || status=$?
# TRY ONLY (places lane): the same screens in dark mode, on from where smoke.yaml stopped.
if [ "$status" -eq 0 ]; then
  adb shell cmd uimode night yes || true
  sleep 3
  maestro test dark.yaml --test-output-dir "../../$OUT/dark" >> "../../$OUT/maestro.log" 2>&1 || status=$?
fi
cd ../..
# The whole log goes in the job output too, since the run's artifact can be slow to reach.
echo "::group::Maestro log"; cat "$OUT/maestro.log"; echo "::endgroup::"
# One line per step, in order and nested flows included, so a failure names the exact step it stopped at.
for f in $(find "$OUT" -maxdepth 3 -name "commands*.json" 2>/dev/null); do
  echo "::group::Steps in $f"
  jq -r '.. | objects | select(has("command") and has("metadata")) | "\(.metadata.status // "-")\t\(.command | keys[0])\t\(.command | tostring | .[0:160])"' "$f" 2>/dev/null | tail -n 80 || true
  echo "::endgroup::"
done
# Each takeScreenshot lands beside the flow; gather them for the artifact.
find .maestro -name '*.png' -exec mv {} "$OUT/" \; 2>/dev/null || true
adb exec-out screencap -p > "$OUT/last-screen.png" || true
if [ "$status" -ne 0 ]; then
  set +e
  # What was on screen and what the app said, in the job output, since a failed step names only the line it stopped at.
  echo "::group::On screen when it stopped"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/ui.xml | grep -o 'text="[^"]*"\|content-desc="[^"]*"' | grep -v '=""' | head -60
  echo "::endgroup::"
  echo "::group::The app's log"
  adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|ReactNative|DevLauncher|expo" | tail -n 120
  echo "::endgroup::"
  echo "::group::Metro"
  tail -n 80 "${RUNNER_TEMP:-/tmp}/metro.log" 2>/dev/null
  echo "::endgroup::"
fi
exit "$status"
