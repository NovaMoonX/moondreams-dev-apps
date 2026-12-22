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
cd ../..
# The screen flows (.maestro/live/screens/, one file per screen PR): after the smoke flow, in the same signed-in app,
# each seeds the database emulator (.maestro/live/seed.js) and photographs its screen, once in light and once in dark,
# since the app follows the phone's theme. One file each, so PRs adding screens don't edit the same flow.
if [ "$status" -eq 0 ] && compgen -G ".maestro/live/screens/*.yaml" >/dev/null; then
  for theme in light dark; do
    if [ "$theme" = dark ]; then adb shell cmd uimode night yes >/dev/null; else adb shell cmd uimode night no >/dev/null; fi
    sleep 2
    for flow in .maestro/live/screens/*.yaml; do
      name=$(basename "$flow" .yaml)
      maestro test "$flow" -e THEME="$theme" --test-output-dir "$OUT/$name-$theme" >> "$OUT/maestro.log" 2>&1 || { echo "::error::Screen flow $name ($theme) failed."; status=1; }
    done
  done
  adb shell cmd uimode night no >/dev/null || true
fi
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
set +e
# Screens in light and dark (.maestro/screens/, README there): each flow a PR adds or changes there, or every one with
# the all-screens label, runs once with the phone light and once dark. Each starts from a fresh install
# with the made-up data (lib/start.yaml), so one screen's flow failing doesn't stop the next. Its screenshots go to .qa/ci/screens as
# <flow>--<screenshot>--light.png and --dark.png, which the PR comment shows side by side.
screens=()
if [ "${ALL_SCREENS:-false}" = true ]; then
  for f in .maestro/screens/*.yaml; do [ -e "$f" ] && screens+=("$(basename "$f" .yaml)"); done
else
  for f in ${SCREENS_CHANGED:-}; do
    case "$f" in */.maestro/screens/*.yaml) [ -e ".maestro/screens/$(basename "$f")" ] && screens+=("$(basename "$f" .yaml)") ;; esac
  done
fi
if [ ${#screens[@]} -gt 0 ]; then
  mkdir -p "$OUT/screens"
  for mode in light dark; do
    adb shell cmd uimode night "$([ "$mode" = dark ] && echo yes || echo no)"
    for name in "${screens[@]}"; do
      runout="$OUT/screens/run-$mode-$name"; mkdir -p "$runout"
      echo "::group::Screens: $name ($mode)"
      (cd .maestro/screens && maestro test "$name.yaml" --test-output-dir "../../$runout" > "../../$runout/maestro.log" 2>&1)
      rc=$?
      cat "$runout/maestro.log"
      echo "::endgroup::"
      if [ "$rc" -ne 0 ]; then
        status=1
        echo "::error::The screens flow $name failed with the phone $mode."
        adb exec-out screencap -p > "$OUT/screens/${name}--stopped--$mode.png"
      fi
      # Its screenshots, named for the flow and the mode; Maestro's own failure shots stay in the run's files.
      while IFS= read -r shot; do
        mv "$shot" "$OUT/screens/${name}--$(basename "$shot" .png)--$mode.png"
      done < <(find .maestro/screens -maxdepth 1 -name '*.png')
    done
  done
  adb shell cmd uimode night no
fi
exit "$status"
