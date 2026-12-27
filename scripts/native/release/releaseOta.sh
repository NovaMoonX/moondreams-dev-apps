#!/usr/bin/env bash
# Read-only checks for an over-the-air update of one mobile app (docs/conventions/mobile-release.md "What can't go over the air").
#   bash scripts/native/release/releaseOta.sh <app> --check   is this checkout's native fingerprint a finished production build's, on both platforms?
#                                                              exit 0 yes, 10 no (needs a version bump), 2 couldn't tell
#     A store build made on GitHub's runners isn't listed on EAS, so its release tag records the fingerprint
#     ("fingerprint-<platform>: <hash>" in the <app>-mobile-v<version> tag's message); either record counts.
#   bash scripts/native/release/releaseOta.sh <app> --next    prints the next update number of the app's version (from its <app>-mobile-v<version>-ota.<N> tags)
set -Eeuo pipefail
APP="${1:-}"
MODE="${2:-}"
cd "$(dirname "$0")/../../.."
ROOT="$(pwd)"
[[ "$APP" =~ ^[a-z0-9-]+$ && -f "native/$APP/app.config.js" ]] || { echo "✗ Usage: releaseOta.sh <app> --check|--next (an app under native/)." >&2; exit 2; }
cd "native/$APP"
BUILDS_URL="https://expo.dev/accounts/${EXPO_ACCOUNT:-novamoon}/projects/$APP/builds"

if command -v eas >/dev/null 2>&1; then EAS=(eas); else EAS=(npx --yes eas-cli@latest); fi
# Reads JSON from stdin (skipping any banner before the first { or [) and prints the expression's value for `j`.
json() { node -e 'const s=require("fs").readFileSync(0,"utf8");const j=JSON.parse(s.slice(s.search(/[\[{]/)));const r=(function(j){return '"$1"'})(j);if(r!==undefined)console.log(r)'; }
app_version() { grep -oE "version: '[0-9]+\.[0-9]+\.[0-9]+'" app.config.js | head -1 | grep -oE "[0-9]+\.[0-9]+\.[0-9]+" || true; }

if [[ "$MODE" == "--next" ]]; then
  git -C "$ROOT" fetch --tags --force --quiet 2>/dev/null || echo "::warning::Couldn't fetch tags, so the number may be out of date." >&2
  version="$(app_version)"
  [[ -n "$version" ]] || { echo "✗ Couldn't read the version from native/$APP/app.config.js." >&2; exit 2; }
  highest="$(git -C "$ROOT" tag --list "$APP-mobile-v$version-ota.*" | sed -E 's/.*-ota\.//' | grep -E '^[0-9]+$' | sort -n | tail -n1 || true)"
  echo $(( ${highest:-0} + 1 ))
  exit 0
fi
[[ "$MODE" == "--check" ]] || { echo "✗ Use --check or --next." >&2; exit 2; }

# Finished production builds, newest first, as "buildNumber|appVersion|fingerprint|date|id"; fails only when eas itself failed.
builds_for() { # platform [fingerprint]
  local args=(--platform "$1" --build-profile production --status finished --limit 1 --json --non-interactive)
  [[ -n "${2:-}" ]] && args+=(--fingerprint-hash "$2")
  { "${EAS[@]}" build:list "${args[@]}" \
    | json 'j.map((b)=>[b.appBuildVersion,b.appVersion,(b.fingerprint&&b.fingerprint.hash)||"",String(b.completedAt||b.createdAt).slice(0,10),b.id].join("|")).join("\n")'; } 2>/dev/null
}

# The release tag of a build made on GitHub's runners, as "tag|date", when its message records this fingerprint.
tagged_build() { # platform fingerprint
  local tag date
  while IFS='|' read -r tag date; do
    [[ "$tag" =~ ^$APP-mobile-v[0-9]+\.[0-9]+\.[0-9]+$ ]] || continue
    if grep -qx "fingerprint-$1: $2" <<<"$(git -C "$ROOT" tag -l --format='%(contents)' "$tag")"; then echo "$tag|$date"; return 0; fi
  done < <(git -C "$ROOT" for-each-ref "refs/tags/$APP-mobile-v*" --sort=-creatordate --format='%(refname:short)|%(creatordate:short)')
  return 0
}

git -C "$ROOT" fetch --tags --force --quiet 2>/dev/null || echo "::warning::Couldn't fetch tags, so a build made on GitHub's runners may be missed." >&2
changed=0
for platform in ios android; do
  hash="$("${EAS[@]}" fingerprint:generate --platform "$platform" --environment production --json --non-interactive 2>/dev/null | json 'j.hash' || true)"
  [[ -n "$hash" ]] || { echo "✗ Couldn't compute the $platform fingerprint. Try: cd native/$APP && eas fingerprint:generate --platform $platform --environment production" >&2; exit 2; }
  match="$(builds_for "$platform" "$hash")" || { echo "✗ Couldn't list the $platform production builds (eas build:list failed). This is not a native change." >&2; exit 2; }
  if [[ -n "$match" ]]; then
    IFS='|' read -r number version _ date id <<<"$match"
    echo "✓ $platform  ${hash:0:7}  matches production build $number (v$version, $date): an update reaches it  $BUILDS_URL/$id"
    continue
  fi
  tagged="$(tagged_build "$platform" "$hash")"
  if [[ -n "$tagged" ]]; then
    IFS='|' read -r tag date <<<"$tagged"
    echo "✓ $platform  ${hash:0:7}  matches the store build released as $tag ($date, built on GitHub's runners): an update reaches it"
    continue
  fi
  changed=1
  latest="$(builds_for "$platform" || echo '?')"
  if [[ "$latest" == "?" || -z "$latest" ]]; then
    echo "• $platform  ${hash:0:7}  no finished production build has this fingerprint"
  else
    IFS='|' read -r number version fp date _ <<<"$latest"
    echo "• $platform  ${hash:0:7}  no production build has this fingerprint (the latest is build $number, v$version, ${fp:0:7}, $date)"
  fi
done
if (( changed )); then
  echo "Native code or the version changed since the last store build: an update would reach no one. This needs a version bump."
  exit 10
fi
echo "Native code and version match a production build on both platforms: an update reaches it."
