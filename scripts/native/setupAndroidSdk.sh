#!/usr/bin/env bash
# Sets up the Android SDK, an emulator image and an emulator (AVD) in a Linux cloud session, so a mobile app under
# native/<app>/ can be built and run there (`npx expo run:android`). Safe to run again: each step skips what is done.
#
#   bash scripts/native/setupAndroidSdk.sh [<app>]      (default app: the first folder under native/ with a package.json)
#
# Versions come from the app's own React Native (node_modules/react-native/gradle/libs.versions.toml), so they follow
# an upgrade; run `npm ci` in the app first. Needs a JDK 17 or newer (AGP 9) and network access to dl.google.com
# (the SDK and Google's Maven). Gradle finds the SDK through ANDROID_HOME, so the generated android/ folder needs no
# local.properties. Prints what to run next at the end.
set -euo pipefail

if [[ "$(uname -s)" != Linux || "$(uname -m)" != x86_64 ]]; then
  echo "This sets up a Linux x86_64 cloud session. On a Mac, use Android Studio's SDK and emulator instead." >&2
  exit 1
fi
command -v java >/dev/null || { echo "Needs JDK 17 or newer (found: none). On Ubuntu: sudo apt-get install -y openjdk-17-jdk-headless" >&2; exit 1; }

ROOT="$(git rev-parse --show-toplevel)"
APP="${1:-$(basename "$(dirname "$(ls "$ROOT"/native/*/package.json | head -1)")")}"
APP_DIR="$ROOT/native/$APP"
TOML="$APP_DIR/node_modules/react-native/gradle/libs.versions.toml"
[[ -f "$TOML" ]] || { echo "No React Native in native/$APP; run 'npm ci' in native/$APP first." >&2; exit 1; }

read_version() { sed -nE "s/^$1 = \"([^\"]+)\"/\1/p" "$TOML" | head -1; }
COMPILE_SDK="$(read_version compileSdk)"
BUILD_TOOLS="$(read_version buildTools)"
NDK="$(read_version ndkVersion)"
# The emulator image matches targetSdk: compileSdk can be a preview level with no stable image yet.
IMAGE_API="$(read_version targetSdk)"
IMAGE="system-images;android-$IMAGE_API;google_apis;x86_64"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"
SDKMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
AVDMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager"
AVD="${AVD_NAME:-moondreams-api$IMAGE_API}"

java_major="$(java -version 2>&1 | sed -nE 's/.*version "([0-9]+).*/\1/p' | head -1 || true)"
if [[ -z "$java_major" || "$java_major" -lt 17 ]]; then
  echo "Needs JDK 17 or newer (found: ${java_major:-none}). On Ubuntu: sudo apt-get install -y openjdk-17-jdk-headless" >&2
  exit 1
fi

# The command-line tools: Google's archive lists the current build; this number is the one known to work.
CMDLINE_BUILD="${CMDLINE_TOOLS_BUILD:-13114758}"
if [[ ! -x "$SDKMANAGER" ]]; then
  echo "Downloading the Android command-line tools…"
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/tools.zip" "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_BUILD}_latest.zip"
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  unzip -q "$tmp/tools.zip" -d "$tmp"
  rm -rf "$ANDROID_HOME/cmdline-tools/latest"
  mv "$tmp/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  rm -rf "$tmp"
fi

echo "Installing platform $COMPILE_SDK, build tools $BUILD_TOOLS, NDK $NDK and the API $IMAGE_API emulator image…"
# `yes` ends with SIGPIPE once sdkmanager stops reading, which pipefail would count as a failure.
set +o pipefail
yes | "$SDKMANAGER" --licenses >/dev/null
set -o pipefail
"$SDKMANAGER" --install \
  "platform-tools" "emulator" \
  "platforms;android-$COMPILE_SDK" "build-tools;$BUILD_TOOLS" "ndk;$NDK" \
  "platforms;android-$IMAGE_API" "$IMAGE" >/dev/null

if ! "$AVDMANAGER" list avd -c | grep -qx "$AVD"; then
  echo "Creating the emulator $AVD…"
  echo no | "$AVDMANAGER" create avd -n "$AVD" -k "$IMAGE" -d pixel_7 >/dev/null
fi

cat <<DONE

Android SDK ready in $ANDROID_HOME (emulator: $AVD). In this shell:

  export ANDROID_HOME="$ANDROID_HOME" PATH="\$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator"
  emulator -avd $AVD -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect &   # headless; -accel off if no KVM
  adb wait-for-device && cd native/$APP && npx expo run:android
DONE
