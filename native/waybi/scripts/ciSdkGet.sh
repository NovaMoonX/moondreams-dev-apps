#!/usr/bin/env bash
# Gets the Android NDK the build needs before Gradle asks for it, with up to three tries (Dec 28): a broken download on
# one runner ("Archive is not a ZIP archive" for NDK 27.1.12297006 on #2019) failed a whole phone part 1 minute into its
# Reads the version from React Native's own list (node_modules), so it follows React Native when that moves.
# Reads the version from React Native's own list (node_modules), so it follows React Native when that moves.
# Usage: ciSdkGet.sh            (needs ANDROID_HOME or ANDROID_SDK_ROOT, and npm ci done)
#        ciSdkGet.sh --version  (prints the NDK version only, for the cache key)
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
toml="$here/../node_modules/react-native/gradle/libs.versions.toml"
version="$(sed -nE 's/^ndkVersion *= *"([0-9.]+)".*/\1/p' "$toml" 2> /dev/null | head -n 1)"
[ -n "$version" ] || { echo "::error::Couldn't read the NDK version from $toml."; exit 1; }
[ "${1:-}" = --version ] && { echo "$version"; exit 0; }

sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$sdk" ] || { echo "::error::No ANDROID_HOME or ANDROID_SDK_ROOT on this runner."; exit 1; }
manager="$sdk/cmdline-tools/latest/bin/sdkmanager"
[ -x "$manager" ] || manager="$(command -v sdkmanager || true)"
[ -n "$manager" ] || { echo "::error::No sdkmanager on this runner."; exit 1; }
dir="$sdk/ndk/$version"

ready() { [ -f "$dir/source.properties" ] && grep -q "Pkg.Revision *= *$version" "$dir/source.properties"; }
if ready; then
  echo "NDK $version is already on the runner."
  exit 0
fi
for wait in 20 60 0; do
  echo "Getting NDK $version."
  if "$manager" --install "ndk;$version" > "${RUNNER_TEMP:-/tmp}/ndk.log" 2>&1 && ready; then
    echo "NDK $version is ready."
    exit 0
  fi
  tail -n 5 "${RUNNER_TEMP:-/tmp}/ndk.log"
  # What a broken try leaves: the unpacked folder and the SDK manager's own downloads.
  rm -rf "$dir" "$sdk/.temp" "$sdk/.downloadIntermediates"
  [ "$wait" -gt 0 ] || { echo "::error::Couldn't get NDK $version after three tries."; exit 1; }
  echo "::warning::Getting NDK $version failed; trying again in ${wait} seconds."
  sleep "$wait"
done
