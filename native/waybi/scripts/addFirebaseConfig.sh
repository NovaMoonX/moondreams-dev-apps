#!/usr/bin/env bash
# Copies Waybi's two Firebase config files from your Downloads folder into native/waybi/, under the names the build
# reads, and checks they belong to this app. git ignores both files, so they never reach the public repo.
#
#   npm run firebase:config                 (from native/waybi)
#   npm run firebase:config -- <folder>     (look somewhere other than ~/Downloads)
#
# Takes the newest google-services*.json and GoogleService-Info*.plist there, so a browser's "(1)" or "(2)" suffix
# is fine. EAS builds get the same files from file environment variables instead (#1529).
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
FROM="${1:-$HOME/Downloads}"
BUNDLE_ID="dev.moondreams.waybi"

newest() { ls -t "$FROM"/$1 2>/dev/null | head -1 || true; }
android="$(newest 'google-services*.json')"
ios="$(newest 'GoogleService-Info*.plist')"
[[ -n "$android" ]] || { echo "No google-services*.json in $FROM" >&2; exit 1; }
[[ -n "$ios" ]] || { echo "No GoogleService-Info*.plist in $FROM" >&2; exit 1; }

grep -q "\"package_name\": *\"$BUNDLE_ID\"" "$android" \
  || { echo "$(basename "$android") is not for the Android app $BUNDLE_ID (wrong app in the Firebase console?)" >&2; exit 1; }
grep -A1 '<key>BUNDLE_ID</key>' "$ios" | grep -q "<string>$BUNDLE_ID</string>" \
  || { echo "$(basename "$ios") is not for the iOS app $BUNDLE_ID (wrong app in the Firebase console?)" >&2; exit 1; }

cp "$android" "$APP_DIR/google-services.json"
cp "$ios" "$APP_DIR/GoogleService-Info.plist"

cd "$APP_DIR"
git check-ignore -q google-services.json && git check-ignore -q GoogleService-Info.plist \
  || { echo "Copied, but git is not ignoring them: don't commit until native/waybi/.gitignore lists both." >&2; exit 1; }

project="$(sed -nE 's/.*"project_id": *"([^"]+)".*/\1/p' google-services.json | head -1)"
echo "Copied both files into native/waybi/ (Firebase project: ${project:-unknown}). Git ignores them."
echo "Next: npm ci, then npx expo run:ios or npx expo run:android"
