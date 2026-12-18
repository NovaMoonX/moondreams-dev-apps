#!/usr/bin/env bash
# Cold-launches a mobile app on a simulator or emulator, gets to a screen and saves a screenshot, in light or dark.
# Ported from the owner's Angelia repo (.claude/skills/pr-wrap-up/tools/qa-run.sh) for any app under native/<app>/.
#
#   scripts/native/qa-run.sh <app> <ios|android> <shot-name> [--theme light|dark] [--link <url>] [--flow <flow.yaml>]
#
#   --theme   set the device to light or dark before launch (default: leave it)
#   --link    open a deep link after launch (e.g. waybi://...)
#   --flow    run a Maestro flow last (a relative path resolves from native/<app>/.maestro)
#
# Devices: IOS_UDID (default: the booted simulator) / ANDROID_SERIAL (default: the first adb device).
# Output: native/<app>/.qa/shots/<platform>/<shot-name>[-<theme>].png (gitignored); the path is printed last.
# Before it: the root's emulators running (`npm run emulators`), Metro on them (`npm run start:emulators` in the app),
# a dev client installed on the device. The app is re-seeded first when it has a `seed` script.
# Cloud sessions run Linux: Android only (scripts/native/setupAndroidSdk.sh). iOS runs on the owner's Mac.
set -uo pipefail
ROOT="$(git rev-parse --show-toplevel)"
APP="${1:?app id (a folder under native/)}"; PLATFORM="${2:?ios or android}"; NAME="${3:?shot name}"; shift 3
APP_DIR="$ROOT/native/$APP"
FLOWS="$APP_DIR/.maestro"
OUT="$APP_DIR/.qa/shots"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
[[ -d "$APP_DIR" ]] || { echo "no app at native/$APP" >&2; exit 2; }

THEME=""; LINK=""; FLOW=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --theme) THEME="$2"; shift 2 ;;
    --link) LINK="$2"; shift 2 ;;
    --flow) FLOW="$2"; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
[[ "$PLATFORM" == ios || "$PLATFORM" == android ]] || { echo "the platform is ios or android, not $PLATFORM" >&2; exit 2; }
[[ -z "$THEME" || "$THEME" == light || "$THEME" == dark ]] || { echo "--theme is light or dark" >&2; exit 2; }
resolve_flow() { case "$1" in /*) echo "$1" ;; *) [[ -f "$1" ]] && echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")" || echo "$FLOWS/$1" ;; esac; }

# The bundle id and Android package are the same (`dev.moondreams.<app>`); read them from the app's config.
BUNDLE_ID="$(cd "$APP_DIR" && node -e "const c=require('./app.config.js');const e=(c.default??c).expo;console.log(process.argv[1]==='ios'?e.ios.bundleIdentifier:e.android.package)" "$PLATFORM")"
[[ -n "$BUNDLE_ID" ]] || { echo "no bundle id in native/$APP/app.config.js" >&2; exit 1; }

if [[ "$PLATFORM" == ios ]]; then
  DEVICE="${IOS_UDID:-$(xcrun simctl list devices booted | grep -oE '[0-9A-F-]{36}' | head -1)}"
else
  DEVICE="${ANDROID_SERIAL:-$(adb devices | awk 'NR>1 && $2=="device" {print $1; exit}')}"
fi
[[ -n "$DEVICE" ]] || { echo "no $PLATFORM device found" >&2; exit 1; }

mkdir -p "$OUT/$PLATFORM" "$APP_DIR/.qa"
maestro_run() { maestro --device "$DEVICE" test "$@" > "$APP_DIR/.qa/last-flow.log" 2>&1 || echo "flow failed: $(grep -E 'FAILED' "$APP_DIR/.qa/last-flow.log" | head -2)"; }

stop_app() {
  if [[ "$PLATFORM" == ios ]]; then xcrun simctl terminate "$DEVICE" "$BUNDLE_ID" 2>/dev/null
  else adb -s "$DEVICE" shell am force-stop "$BUNDLE_ID"; fi
}

# Close the app before re-seeding: rewriting a signed-in person's data under a live app can stall its next write.
stop_app
if [[ "$PLATFORM" == android ]]; then
  # Inside the Android emulator 127.0.0.1 is the phone itself: forward Metro and the emulators to the computer.
  for port in 8081 9000 9099 8080 9199 5001; do adb -s "$DEVICE" reverse "tcp:$port" "tcp:$port" >/dev/null; done
fi
if (cd "$APP_DIR" && node -e "process.exit(require('./package.json').scripts?.seed ? 0 : 1)"); then
  (cd "$APP_DIR" && npm run -s seed >/dev/null) || { echo "seed failed (are the emulators running?)" >&2; exit 1; }
fi

if [[ -n "$THEME" ]]; then
  if [[ "$PLATFORM" == ios ]]; then xcrun simctl ui "$DEVICE" appearance "$THEME"
  else adb -s "$DEVICE" shell cmd uimode night "$([[ "$THEME" == dark ]] && echo yes || echo no)" >/dev/null; fi
fi

if [[ "$PLATFORM" == ios ]]; then xcrun simctl launch "$DEVICE" "$BUNDLE_ID" >/dev/null
else adb -s "$DEVICE" shell monkey -p "$BUNDLE_ID" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; fi
sleep "${QA_LAUNCH_WAIT:-14}"
[[ -f "$FLOWS/dismiss-overlays.yaml" ]] && maestro_run "$FLOWS/dismiss-overlays.yaml"

if [[ -n "$LINK" ]]; then
  if [[ "$PLATFORM" == ios ]]; then
    xcrun simctl openurl "$DEVICE" "$LINK"; sleep 2
    [[ -f "$FLOWS/confirm-open-link.yaml" ]] && maestro_run "$FLOWS/confirm-open-link.yaml"
  else
    adb -s "$DEVICE" shell am start -W -a android.intent.action.VIEW -d "$LINK" "$BUNDLE_ID" >/dev/null 2>&1
  fi
  sleep 5
fi

[[ -n "$FLOW" ]] && { maestro_run "$(resolve_flow "$FLOW")"; sleep 2; }

SHOT="$OUT/$PLATFORM/$NAME${THEME:+-$THEME}.png"
if [[ "$PLATFORM" == ios ]]; then xcrun simctl io "$DEVICE" screenshot "$SHOT" >/dev/null || { echo "screenshot failed" >&2; exit 1; }
else adb -s "$DEVICE" exec-out screencap -p > "$SHOT" || { echo "screenshot failed" >&2; exit 1; }; fi
[[ -s "$SHOT" ]] || { echo "screenshot failed: $SHOT is empty" >&2; exit 1; }
echo "$SHOT"
