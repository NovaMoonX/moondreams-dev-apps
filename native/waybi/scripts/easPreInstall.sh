#!/usr/bin/env bash
# EAS's pre-install hook (package.json "eas-build-pre-install"). An iOS build compiles the shared Kotlin core at pod install
# (modules/waybi-tracking/ios/WaybiTracking.podspec), which needs a JDK 17 to 21 and Gradle 8.14; EAS's macOS images
# have no Gradle, so both are put in .tools/, where the podspec looks first. Android builds need nothing from here.
set -euo pipefail
[[ "${EAS_BUILD_PLATFORM:-}" == "ios" ]] || exit 0
cd "$(dirname "$0")/.."
TOOLS="$(pwd)/.tools"
GRADLE_VERSION=8.14.3
mkdir -p "$TOOLS"

jdk_ok() { [[ -x "$1/bin/java" ]] && grep -qE 'version "(17|18|19|20|21)[."]' <<<"$("$1/bin/java" -version 2>&1)"; }
jdk=""
for version in 17 21; do
  candidate="$(/usr/libexec/java_home -v "$version" 2>/dev/null || true)"
  if [[ -n "$candidate" ]] && jdk_ok "$candidate"; then jdk="$candidate"; break; fi
done
if [[ -z "$jdk" ]]; then
  arch="$(uname -m | sed 's/arm64/aarch64/; s/x86_64/x64/')"
  echo "[waybi] No JDK 17 to 21 on this machine; downloading Temurin 17 ($arch)"
  curl -fsSL "https://api.adoptium.net/v3/binary/latest/17/ga/mac/$arch/jdk/hotspot/normal/eclipse" -o "$TOOLS/jdk.tar.gz"
  mkdir -p "$TOOLS/jdk-download"
  tar -xzf "$TOOLS/jdk.tar.gz" -C "$TOOLS/jdk-download" --strip-components 1
  rm -f "$TOOLS/jdk.tar.gz"
  jdk="$TOOLS/jdk-download/Contents/Home"
  jdk_ok "$jdk" || { echo "[waybi] The downloaded JDK doesn't run." >&2; exit 1; }
fi
ln -sfn "$jdk" "$TOOLS/jdk"
echo "[waybi] JDK: $jdk"

if [[ ! -x "$TOOLS/gradle/bin/gradle" ]]; then
  echo "[waybi] Downloading Gradle $GRADLE_VERSION"
  curl -fsSL "https://services.gradle.org/distributions/gradle-$GRADLE_VERSION-bin.zip" -o "$TOOLS/gradle.zip"
  # Gradle publishes each download's checksum beside it; a mismatch stops the build.
  expected="$(curl -fsSL "https://services.gradle.org/distributions/gradle-$GRADLE_VERSION-bin.zip.sha256")"
  actual="$(shasum -a 256 "$TOOLS/gradle.zip" | cut -d' ' -f1)"
  [[ "$expected" == "$actual" ]] || { echo "[waybi] Gradle's download doesn't match its published checksum." >&2; exit 1; }
  unzip -q -o "$TOOLS/gradle.zip" -d "$TOOLS"
  rm -f "$TOOLS/gradle.zip"
  ln -sfn "$TOOLS/gradle-$GRADLE_VERSION" "$TOOLS/gradle"
fi
JAVA_HOME="$TOOLS/jdk" "$TOOLS/gradle/bin/gradle" --version | grep -E '^Gradle|^JVM'
