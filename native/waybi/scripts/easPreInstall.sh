#!/usr/bin/env bash
# EAS's pre-install hook (package.json "eas-build-pre-install"), for both platforms.
# Every build: the Firebase config files come from the GOOGLE_SERVICES_JSON and GOOGLE_SERVICE_INFO_PLIST file variables
# (paths to EAS's copies), which go to the fixed paths app.config.js reads, so the fingerprint matches CI's and a laptop's.
# iOS builds also compile the shared Kotlin core at pod install (modules/waybi-tracking/ios/WaybiTracking.podspec), which
# needs a JDK 17 to 21 and Gradle 8.14; EAS's macOS images have no Gradle, so both are put in .tools/, where the podspec
# looks first.
set -euo pipefail
cd "$(dirname "$0")/.."

copy_config() { # file-variable-value destination
  [[ -n "$1" ]] || { echo "[waybi] No $2 file variable on EAS; the build uses the copy here, if any."; return 0; }
  [[ -f "$1" ]] || { echo "[waybi] The file variable for $2 points at no file." >&2; exit 1; }
  [[ "$1" -ef "$2" ]] || cp "$1" "$2"
  echo "[waybi] $2 from EAS's file variable"
}
copy_config "${GOOGLE_SERVICES_JSON:-}" google-services.json
copy_config "${GOOGLE_SERVICE_INFO_PLIST:-}" GoogleService-Info.plist

[[ "${EAS_BUILD_PLATFORM:-}" == "ios" ]] || exit 0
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
  # Adoptium's assets API gives the download and its SHA-256 together; a mismatch stops the build.
  # shellcheck disable=SC2016
  read -r link expected < <(curl -fsSL "https://api.adoptium.net/v3/assets/latest/17/hotspot?os=mac&architecture=$arch&image_type=jdk&vendor=eclipse" \
    | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8")).find((x)=>x.binary&&x.binary.image_type==="jdk"&&x.binary.package);if(a)console.log(a.binary.package.link,a.binary.package.checksum)')
  [[ "$link" == https://* && "$expected" =~ ^[0-9a-f]{64}$ ]] || { echo "[waybi] Adoptium didn't give a JDK 17 download with a checksum." >&2; exit 1; }
  curl -fsSL "$link" -o "$TOOLS/jdk.tar.gz"
  actual="$(shasum -a 256 "$TOOLS/jdk.tar.gz" | cut -d' ' -f1)"
  [[ "$expected" == "$actual" ]] || { echo "[waybi] The JDK download doesn't match Adoptium's published checksum." >&2; exit 1; }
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
