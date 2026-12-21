#!/usr/bin/env bash
# Copies Waybi's two Firebase config files from your Downloads folder into native/waybi/, under the names the build
# reads, and checks they belong to this app. git ignores both files, so they never reach the public repo.
#
#   npm run firebase:config                 (from native/waybi)
#   npm run firebase:config -- <folder>     (look somewhere other than ~/Downloads)
#
# Takes the newest google-services*.json and GoogleService-Info*.plist there, so a browser's "(1)" or "(2)" suffix
# is fine. EAS builds get the same files from file environment variables, which scripts/easPreInstall.sh copies to
# these same paths.
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
FROM="${1:-$HOME/Downloads}"
BUNDLE_ID="dev.moondreams.waybi"

newest() { ls -t "$FROM"/$1 2>/dev/null | head -1 || true; }
android="$(newest 'google-services*.json')"
ios="$(newest 'GoogleService-Info*.plist')"
[[ -n "$android" ]] || { echo "No google-services*.json in $FROM" >&2; exit 1; }
[[ -n "$ios" ]] || { echo "No GoogleService-Info*.plist in $FROM" >&2; exit 1; }

# The ids each file was made for. plutil reads any plist (XML or binary) on a Mac; elsewhere the XML is read as text.
android_ids="$(tr -d '\r' < "$android" | sed -nE 's/.*"package_name": *"([^"]+)".*/\1/p' | sort -u | tr '\n' ' ')"
if command -v plutil >/dev/null; then
  ios_id="$(plutil -extract BUNDLE_ID raw -o - "$ios" 2>/dev/null || true)"
else
  ios_id="$(tr -d '\r' < "$ios" | tr -d '\n\t ' | sed -nE 's#.*<key>BUNDLE_ID</key><string>([^<]*)</string>.*#\1#p')"
fi

[[ " $android_ids" == *" $BUNDLE_ID "* ]] \
  || { echo "$(basename "$android") is for ${android_ids:-no app id}, not $BUNDLE_ID. Pick the Android app $BUNDLE_ID in the Firebase console and download its file again." >&2; exit 1; }
[[ "$ios_id" == "$BUNDLE_ID" ]] \
  || { echo "$(basename "$ios") is for ${ios_id:-no bundle id}, not $BUNDLE_ID. Pick the iOS app $BUNDLE_ID in the Firebase console and download its file again." >&2; exit 1; }

# Checked before copying, so a file git would pick up never lands in the repo (git check-ignore needs no file).
cd "$APP_DIR"
git check-ignore -q google-services.json && git check-ignore -q GoogleService-Info.plist \
  || { echo "Nothing copied: git is not ignoring these names here, so they could be committed. native/waybi/.gitignore must list both." >&2; exit 1; }

cp "$android" "$APP_DIR/google-services.json"
cp "$ios" "$APP_DIR/GoogleService-Info.plist"

project="$(sed -nE 's/.*"project_id": *"([^"]+)".*/\1/p' google-services.json | head -1)"
echo "Copied both files into native/waybi/ (Firebase project: ${project:-unknown}). Git ignores them."
echo "Next: npm ci, then npx expo run:ios or npx expo run:android"
